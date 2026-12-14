import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  type NotificationPreferences,
  type UserNotification,
} from '~/utils/pushNotifications'

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = window.atob(base64)
  const buffer = new ArrayBuffer(rawData.length)
  const outputArray = new Uint8Array(buffer)
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i)
  }
  return outputArray
}

async function getOrRegisterServiceWorker(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration('/')
  if (existing) {
    return existing
  }

  try {
    const swRes = await fetch('/sw.js', { method: 'HEAD' })
    const contentType = swRes.headers.get('content-type') || ''
    if (swRes.ok && contentType.includes('javascript')) {
      return await navigator.serviceWorker.register('/sw.js', { scope: '/' })
    }
  } catch {
    // Em dev sem Workbox, cai para /push-sw.js
  }

  return await navigator.serviceWorker.register('/push-sw.js', { scope: '/' })
}

async function waitForActiveRegistration(
  reg: ServiceWorkerRegistration,
): Promise<ServiceWorkerRegistration> {
  if (reg.active) {
    return reg
  }
  return await Promise.race([
    navigator.serviceWorker.ready,
    new Promise<ServiceWorkerRegistration>((resolve) => setTimeout(() => resolve(reg), 2500)),
  ])
}

export function usePushNotifications() {
  const config = useRuntimeConfig()

  const isSupported = useState<boolean>('push:supported', () => false)
  const needsIosInstall = useState<boolean>('push:ios-install', () => false)
  const permission = useState<NotificationPermission>('push:permission', () => 'default')
  const isSubscribed = useState<boolean>('push:subscribed', () => false)
  const activeDevices = useState<number>('push:active-devices', () => 0)
  const loading = useState<boolean>('push:loading', () => false)
  const testing = useState<boolean>('push:testing', () => false)
  const errorMessage = useState<string | null>('push:error', () => null)
  const initialized = useState<boolean>('push:initialized', () => false)
  const notifications = useState<UserNotification[]>('push:notifications-history', () => [])
  const unreadCount = useState<number>('push:unread-count', () => 0)
  const loadingNotifications = useState<boolean>('push:loading-notifications', () => false)

  const preferences = useState<NotificationPreferences>('push:preferences', () => ({
    user_id: '',
    ...DEFAULT_NOTIFICATION_PREFERENCES,
  }))

  async function refreshState() {
    if (!import.meta.client) {
      return
    }

    const ua = navigator.userAgent || ''
    const isIOS =
      /iPad|iPhone|iPod/.test(ua) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as unknown as { standalone?: boolean }).standalone === true

    needsIosInstall.value = isIOS && !isStandalone

    const supported =
      'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

    isSupported.value = supported
    if (!supported) {
      isSubscribed.value = false
      return
    }

    permission.value = Notification.permission

    try {
      const reg = await navigator.serviceWorker.getRegistration('/')
      if (reg) {
        const sub = await reg.pushManager.getSubscription()
        isSubscribed.value = Boolean(sub)
      } else {
        isSubscribed.value = false
      }
    } catch {
      isSubscribed.value = false
    }
  }

  async function fetchPreferences() {
    if (!import.meta.client || !navigator.onLine) {
      return
    }
    try {
      const res = await $fetch<{ preferences: NotificationPreferences; activeDevices: number }>(
        '/api/push/preferences',
      )
      if (res?.preferences) {
        preferences.value = res.preferences
      }
      activeDevices.value = res?.activeDevices ?? 0
    } catch {
      // Silencioso quando offline/deslogado
    }
  }

  async function fetchNotifications() {
    if (!import.meta.client || !navigator.onLine) {
      return
    }
    loadingNotifications.value = notifications.value.length === 0
    try {
      const res = await $fetch<{ notifications: UserNotification[]; unreadCount: number }>(
        '/api/push/notifications',
      )
      notifications.value = res?.notifications || []
      unreadCount.value = res?.unreadCount ?? 0
    } catch {
      // Silencioso quando offline/deslogado
    } finally {
      loadingNotifications.value = false
    }
  }

  async function markAsRead(id: string) {
    const target = notifications.value.find((n) => n.id === id)
    if (target && !target.read_at) {
      target.read_at = new Date().toISOString()
      unreadCount.value = Math.max(0, unreadCount.value - 1)
    }
    if (!import.meta.client || !navigator.onLine) {
      return
    }
    try {
      const res = await $fetch<{ success: boolean; unreadCount: number }>(
        '/api/push/notifications-read',
        {
          method: 'POST',
          body: { id },
        },
      )
      if (typeof res?.unreadCount === 'number') {
        unreadCount.value = res.unreadCount
      }
    } catch {
      // Não-bloqueante
    }
  }

  async function markAllAsRead() {
    const nowIso = new Date().toISOString()
    notifications.value = notifications.value.map((n) =>
      n.read_at ? n : { ...n, read_at: nowIso },
    )
    unreadCount.value = 0
    if (!import.meta.client || !navigator.onLine) {
      return
    }
    try {
      await $fetch('/api/push/notifications-read', {
        method: 'POST',
        body: { all: true },
      })
    } catch {
      await fetchNotifications()
    }
  }

  async function initPushState() {
    if (!import.meta.client) {
      return
    }
    await refreshState()
    if (!initialized.value && navigator.onLine) {
      initialized.value = true
      await Promise.all([fetchPreferences(), fetchNotifications()])
    }
  }

  async function subscribe(): Promise<{ success: boolean; message?: string }> {
    if (!import.meta.client) {
      return { success: false, message: 'Disponível apenas no navegador.' }
    }
    if (!navigator.onLine) {
      return { success: false, message: 'Conecte-se à internet para ativar as notificações.' }
    }

    errorMessage.value = null
    if (!isSupported.value) {
      const msg = needsIosInstall.value
        ? 'No iPhone/iPad, adicione o Meus Veículos à Tela de Início (Compartilhar → Adicionar à Tela de Início) para ativar notificações.'
        : 'Este navegador não suporta notificações Web Push.'
      errorMessage.value = msg
      return { success: false, message: msg }
    }

    const vapidPublicKey = (config.public?.vapidPublicKey as string) || ''
    if (!vapidPublicKey) {
      const msg = 'Chave pública VAPID não configurada no servidor.'
      errorMessage.value = msg
      return { success: false, message: msg }
    }

    loading.value = true
    try {
      const permResult = await Notification.requestPermission()
      permission.value = permResult

      if (permResult === 'denied') {
        const msg =
          'Permissão bloqueada no navegador. Libere as notificações nas configurações do site e tente novamente.'
        errorMessage.value = msg
        return { success: false, message: msg }
      }

      if (permResult !== 'granted') {
        const msg = 'Você fechou o pedido de permissão antes de confirmar.'
        errorMessage.value = msg
        return { success: false, message: msg }
      }

      const rawReg = await getOrRegisterServiceWorker()
      const reg = await waitForActiveRegistration(rawReg)

      let sub = await reg.pushManager.getSubscription()
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
        })
      }

      const subJson = sub.toJSON()
      if (!subJson.endpoint || !subJson.keys?.p256dh || !subJson.keys?.auth) {
        throw new Error('Falha ao obter chaves criptográficas do navegador.')
      }

      await $fetch('/api/push/subscribe', {
        method: 'POST',
        body: {
          endpoint: subJson.endpoint,
          keys: {
            p256dh: subJson.keys.p256dh,
            auth: subJson.keys.auth,
          },
        },
      })

      isSubscribed.value = true
      await fetchPreferences()
      return { success: true }
    } catch (err: unknown) {
      const e = err as { data?: { message?: string }; message?: string }
      const msg =
        e?.data?.message || e?.message || 'Não foi possível ativar as notificações neste aparelho.'
      errorMessage.value = msg
      return { success: false, message: msg }
    } finally {
      loading.value = false
    }
  }

  async function unsubscribe(): Promise<{ success: boolean; message?: string }> {
    if (!import.meta.client) {
      return { success: false }
    }
    errorMessage.value = null
    loading.value = true

    try {
      const reg = await navigator.serviceWorker.getRegistration('/')
      const sub = reg ? await reg.pushManager.getSubscription() : null

      if (sub) {
        const endpoint = sub.endpoint
        await sub.unsubscribe()
        if (navigator.onLine) {
          await $fetch('/api/push/unsubscribe', {
            method: 'POST',
            body: { endpoint },
          }).catch(() => {})
        }
      }

      isSubscribed.value = false
      await fetchPreferences()
      return { success: true }
    } catch (err: unknown) {
      const e = err as { data?: { message?: string }; message?: string }
      const msg = e?.data?.message || e?.message || 'Erro ao desativar notificações neste aparelho.'
      errorMessage.value = msg
      return { success: false, message: msg }
    } finally {
      loading.value = false
    }
  }

  async function updatePreferences(
    patch: Partial<NotificationPreferences>,
  ): Promise<boolean> {
    if (!import.meta.client || !navigator.onLine) {
      errorMessage.value = 'Conecte-se à internet para salvar preferências.'
      return false
    }

    errorMessage.value = null
    const next = { ...preferences.value, ...patch }
    preferences.value = next

    try {
      const res = await $fetch<{ success: boolean; preferences: NotificationPreferences }>(
        '/api/push/preferences',
        {
          method: 'PUT',
          body: next,
        },
      )
      if (res?.preferences) {
        preferences.value = res.preferences
      }
      return true
    } catch (err: unknown) {
      const e = err as { data?: { message?: string } }
      errorMessage.value = e?.data?.message || 'Erro ao salvar preferências.'
      await fetchPreferences()
      return false
    }
  }

  async function sendTestNotification(): Promise<{ success: boolean; message?: string }> {
    if (!import.meta.client || !navigator.onLine) {
      return { success: false, message: 'Conecte-se à internet para testar o push.' }
    }

    errorMessage.value = null
    testing.value = true
    try {
      await $fetch('/api/push/test', { method: 'POST' })
      return { success: true }
    } catch (err: unknown) {
      const e = err as { data?: { message?: string }; message?: string }
      const msg = e?.data?.message || e?.message || 'Falha ao enviar notificação de teste.'
      errorMessage.value = msg
      return { success: false, message: msg }
    } finally {
      testing.value = false
    }
  }

  async function triggerVehicleAlertCheck(vehicleId: string | null | undefined): Promise<void> {
    if (!import.meta.client || !navigator.onLine || !vehicleId) {
      return
    }
    try {
      const res = await $fetch<{ created?: number }>('/api/push/check-vehicle', {
        method: 'POST',
        body: { vehicleId },
      })
      if (res?.created && res.created > 0) {
        await fetchNotifications()
      }
    } catch {
      // Disparo silencioso não-bloqueante
    }
  }

  return {
    isSupported,
    needsIosInstall,
    permission,
    isSubscribed,
    activeDevices,
    loading,
    testing,
    errorMessage,
    preferences,
    notifications,
    unreadCount,
    loadingNotifications,
    initPushState,
    refreshState,
    fetchPreferences,
    fetchNotifications,
    markAsRead,
    markAllAsRead,
    subscribe,
    unsubscribe,
    updatePreferences,
    sendTestNotification,
    triggerVehicleAlertCheck,
  }
}

