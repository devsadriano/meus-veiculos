import * as webpush from 'web-push'
import type { H3Event } from 'h3'
import type { SupabaseClient } from '@supabase/supabase-js'
import { serverSupabaseClient } from '#supabase/server'
import type { Database } from '~/types/database.types'
import {
  computeCurrentVehicleOdometer,
  evaluateAllMaintenancePlans,
} from '~/utils/maintenanceCalculations'
import {
  evaluateAllVehicleRoutines,
} from '~/utils/routineAlerts'
import {
  evaluateVehicleComponent,
  evaluateVehicleDocument,
} from '~/utils/vehicleLifecycle'
import {
  buildProExpirationAlertCandidate,
  buildVehicleAlertCandidates,
  DEFAULT_NOTIFICATION_PREFERENCES,
  isUserPreferredHourNow,
  type NotificationCategory,
  type NotificationPreferences,
  type PushPayload,
} from '~/utils/pushNotifications'

export interface PushSendResult {
  sent: number
  failed: number
  cleaned: number
}

export interface VehicleCheckResult {
  evaluated: number
  created: number
  sent: number
}

export interface DailyCycleSummary {
  mode: 'hourly' | 'daily'
  usersEvaluated: number
  vehiclesEvaluated: number
  notificationsCreated: number
  pushesSent: number
}

let vapidConfigured = false

export async function requireAuthUser(event: H3Event) {
  const supabase = await serverSupabaseClient<Database>(event)
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser()

  if (error || !user) {
    throw createError({
      statusCode: 401,
      message: 'Autenticação necessária.',
    })
  }

  return { user, supabase }
}

export function detectDeviceLabel(userAgent: string): string {
  const ua = userAgent || ''
  const os = /Android/i.test(ua)
    ? 'Android'
    : /iPhone|iPad|iPod/i.test(ua)
      ? 'iPhone / iOS'
      : /Windows/i.test(ua)
        ? 'Windows'
        : /Mac OS/i.test(ua)
          ? 'Mac'
          : /Linux/i.test(ua)
            ? 'Linux'
            : 'Dispositivo'

  const browser = /Edg\//i.test(ua)
    ? 'Edge'
    : /OPR\//i.test(ua)
      ? 'Opera'
      : /Chrome\//i.test(ua)
        ? 'Chrome'
        : /Firefox\//i.test(ua)
          ? 'Firefox'
          : /Safari\//i.test(ua)
            ? 'Safari'
            : 'Navegador'

  return `${os} / ${browser}`
}

function ensureVapidConfigured(): boolean {
  if (vapidConfigured) {
    return true
  }

  const nodeEnv = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env
  let publicKey = nodeEnv?.NUXT_PUBLIC_VAPID_PUBLIC_KEY || nodeEnv?.VAPID_PUBLIC_KEY || ''
  let privateKey = nodeEnv?.VAPID_PRIVATE_KEY || ''
  let subject = nodeEnv?.VAPID_SUBJECT || 'mailto:contato@meusveiculos.app'

  try {
    const config = useRuntimeConfig()
    if (!publicKey) {
      publicKey = (config.public?.vapidPublicKey as string) || ''
    }
    if (!privateKey) {
      privateKey = (config.vapidPrivateKey as string) || ''
    }
    if (config.vapidSubject) {
      subject = config.vapidSubject as string
    }
  } catch {
    // Fallback fora do contexto Nitro
  }

  if (!publicKey || !privateKey) {
    console.warn('[PushService] Chaves VAPID não configuradas. Disparos push desativados.')
    return false
  }

  webpush.setVapidDetails(subject, publicKey, privateKey)
  vapidConfigured = true
  return true
}

function formatTodayIsoInTimezone(timeZone: string, nowDate = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timeZone || 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(nowDate)

    const year = parts.find((p) => p.type === 'year')?.value
    const month = parts.find((p) => p.type === 'month')?.value
    const day = parts.find((p) => p.type === 'day')?.value
    if (year && month && day) {
      return `${year}-${month}-${day}`
    }
  } catch {
    // Fallback UTC
  }
  return nowDate.toISOString().slice(0, 10)
}

function isCategoryAllowed(
  pref: Omit<NotificationPreferences, 'user_id'> | null | undefined,
  category: NotificationCategory,
): boolean {
  if (category === 'system' || !pref) {
    return true
  }
  return pref[category] !== false
}

export async function sendPushToUser(
  supabase: SupabaseClient<Database>,
  userId: string,
  category: NotificationCategory,
  payload: PushPayload,
  options?: {
    persist?: boolean
    veiculoId?: string | null
    preferences?: Omit<NotificationPreferences, 'user_id'> | null
  },
): Promise<PushSendResult> {
  const result: PushSendResult = { sent: 0, failed: 0, cleaned: 0 }
  if (!userId) {
    return result
  }

  let pref = options?.preferences ?? null
  if (!pref && category !== 'system') {
    const { data } = await supabase
      .from('notification_preferences')
      .select(
        'push_enabled, rotinas_periodicas, manutencao_planos, componentes_pneus, documentos_vencimentos, viagens_lembretes, antecedencia_km, antecedencia_docs_dias, horario_preferido, fuso_horario',
      )
      .eq('user_id', userId)
      .maybeSingle()
    pref = data ?? null
  }

  if (category !== 'system' && !isCategoryAllowed(pref, category)) {
    return result
  }

  if (options?.persist !== false) {
    const { error: histErr } = await supabase.from('user_notifications').insert({
      user_id: userId,
      veiculo_id: options?.veiculoId ?? null,
      category,
      title: payload.title,
      message: payload.message,
      url: payload.url || '/garagem?tab=manutencao',
    })
    if (histErr) {
      console.warn('[PushService] Falha não-bloqueante ao salvar histórico:', histErr.message)
    }
  }

  if (pref && pref.push_enabled === false && category !== 'system') {
    return result
  }

  if (!ensureVapidConfigured()) {
    return result
  }

  const { data: subs, error: subErr } = await supabase
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth')
    .eq('user_id', userId)
    .is('disabled_at', null)

  if (subErr || !subs || subs.length === 0) {
    return result
  }

  const invalidIds: string[] = []
  const usedIds: string[] = []

  await Promise.allSettled(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          JSON.stringify({
            icon: '/pwa-192x192.png',
            badge: '/pwa-192x192.png',
            url: '/garagem?tab=manutencao',
            ...payload,
          }),
        )
        result.sent++
        usedIds.push(sub.id)
      } catch (err: unknown) {
        result.failed++
        const statusCode = (err as { statusCode?: number })?.statusCode
        if (statusCode === 404 || statusCode === 410) {
          invalidIds.push(sub.id)
        } else {
          const msg = err instanceof Error ? err.message : String(err)
          console.warn(`[PushService] Falha ao enviar push (${statusCode || 'ERR'}):`, msg)
        }
      }
    }),
  )

  if (invalidIds.length > 0) {
    await supabase.from('push_subscriptions').delete().in('id', invalidIds)
    result.cleaned = invalidIds.length
  }

  if (usedIds.length > 0) {
    await supabase
      .from('push_subscriptions')
      .update({ last_used_at: new Date().toISOString() })
      .in('id', usedIds)
  }

  return result
}

export async function evaluateAndDispatchVehicleAlerts(
  supabase: SupabaseClient<Database>,
  userId: string,
  vehicleId: string,
  options?: {
    preferences?: Omit<NotificationPreferences, 'user_id'> | null
    nowDate?: Date
  },
): Promise<VehicleCheckResult> {
  const nowDate = options?.nowDate ?? new Date()

  const [
    vehicleRes,
    prefRes,
    fuelRes,
    plansRes,
    maintRes,
    compRes,
    docsRes,
    routinesRes,
    plannedTripsRes,
  ] = await Promise.all([
    supabase
      .from('veiculos')
      .select(
        'id, user_id, tipo, apelido, marca, modelo, data_entrega, data_emissao_nf, modo_uso_severo, pressao_dianteiro_psi, pressao_traseiro_psi',
      )
      .eq('id', vehicleId)
      .eq('user_id', userId)
      .maybeSingle(),
    options?.preferences
      ? Promise.resolve({ data: options.preferences, error: null })
      : supabase
          .from('notification_preferences')
          .select(
            'push_enabled, rotinas_periodicas, manutencao_planos, componentes_pneus, documentos_vencimentos, viagens_lembretes, antecedencia_km, antecedencia_docs_dias, horario_preferido, fuso_horario',
          )
          .eq('user_id', userId)
          .maybeSingle(),
    supabase
      .from('abastecimentos')
      .select('odo_km, bateria_volts, data_hora')
      .eq('user_id', userId)
      .eq('veiculo_id', vehicleId)
      .order('data_hora', { ascending: false })
      .limit(50),
    supabase
      .from('planos_manutencao')
      .select('*')
      .eq('user_id', userId)
      .eq('veiculo_id', vehicleId)
      .eq('ativo', true),
    supabase
      .from('manutencoes')
      .select('*')
      .eq('user_id', userId)
      .eq('veiculo_id', vehicleId)
      .order('odo_km', { ascending: false }),
    supabase
      .from('componentes_veiculo')
      .select('*')
      .eq('user_id', userId)
      .eq('veiculo_id', vehicleId)
      .eq('status', 'ativo'),
    supabase
      .from('documentos_veiculo')
      .select('*')
      .eq('user_id', userId)
      .eq('veiculo_id', vehicleId),
    supabase
      .from('rotinas_veiculo')
      .select('*')
      .eq('user_id', userId)
      .eq('veiculo_id', vehicleId)
      .eq('ativo', true),
    supabase
      .from('viagens')
      .select('id, titulo, origem, destino, status, data_prevista_inicio')
      .eq('user_id', userId)
      .eq('veiculo_id', vehicleId)
      .eq('status', 'planejada')
      .not('data_prevista_inicio', 'is', null),
  ])

  const vehicle = vehicleRes.data
  if (!vehicle) {
    return { evaluated: 0, created: 0, sent: 0 }
  }

  const pref: Omit<NotificationPreferences, 'user_id'> = {
    ...DEFAULT_NOTIFICATION_PREFERENCES,
    ...(prefRes.data ?? {}),
  }

  const todayIso = formatTodayIsoInTimezone(pref.fuso_horario, nowDate)
  const fuelRows = fuelRes.data ?? []
  const maintRows = maintRes.data ?? []
  const compRows = compRes.data ?? []

  const currentOdoKm = computeCurrentVehicleOdometer(
    fuelRows.map((f) => f.odo_km),
    [
      ...maintRows.map((m) => m.odo_km),
      ...compRows.flatMap((c) => [c.odo_instalacao, c.odo_remocao]),
    ],
  )

  const latestBatteryRow = fuelRows.find(
    (f) => f.bateria_volts !== null && Number.isFinite(Number(f.bateria_volts)),
  )
  const latestBatteryVolts = latestBatteryRow ? Number(latestBatteryRow.bateria_volts) : null

  const evaluatedRoutines = evaluateAllVehicleRoutines(routinesRes.data ?? [], todayIso)
  const evaluatedPlans = evaluateAllMaintenancePlans(
    plansRes.data ?? [],
    vehicle,
    maintRows,
    currentOdoKm,
    todayIso,
  )
  const evaluatedComponents = compRows.map((c) =>
    evaluateVehicleComponent(c, vehicle, currentOdoKm, {
      todayIso,
      latestBatteryVolts,
    }),
  )
  const evaluatedDocuments = (docsRes.data ?? []).map((d) =>
    evaluateVehicleDocument(d, todayIso),
  )

  const plannedTrips = plannedTripsRes.error ? [] : (plannedTripsRes.data ?? [])
  const pendingChecklistByTripId: Record<string, number> = {}
  if (plannedTrips.length > 0) {
    const tripIds = plannedTrips.map((t) => t.id)
    const { data: pendingChecks } = await supabase
      .from('checklists')
      .select('viagem_id')
      .eq('user_id', userId)
      .eq('concluido', false)
      .in('viagem_id', tripIds)
    for (const row of pendingChecks ?? []) {
      pendingChecklistByTripId[row.viagem_id] =
        (pendingChecklistByTripId[row.viagem_id] ?? 0) + 1
    }
  }

  const candidates = buildVehicleAlertCandidates({
    vehicle,
    evaluatedRoutines,
    evaluatedPlans,
    evaluatedComponents,
    evaluatedDocuments,
    plannedTrips,
    pendingChecklistByTripId,
    preferences: pref,
    todayIso,
  })

  if (candidates.length === 0) {
    return { evaluated: 0, created: 0, sent: 0 }
  }

  const keys = candidates.map((c) => c.dedupeKey)
  const { data: existingLogs } = await supabase
    .from('notification_dispatch_log')
    .select('dedupe_key')
    .in('dedupe_key', keys)

  const existingSet = new Set((existingLogs ?? []).map((row) => row.dedupe_key))
  const pendingCandidates = candidates.filter((c) => !existingSet.has(c.dedupeKey))

  if (pendingCandidates.length === 0) {
    return { evaluated: candidates.length, created: 0, sent: 0 }
  }

  let created = 0
  let sent = 0

  for (const candidate of pendingCandidates) {
    const { error: logErr } = await supabase.from('notification_dispatch_log').insert({
      user_id: userId,
      veiculo_id: vehicleId,
      dedupe_key: candidate.dedupeKey,
      category: candidate.category,
    })

    if (logErr) {
      // Conflito único ou corrida: não duplica
      continue
    }

    created++
    const pushRes = await sendPushToUser(
      supabase,
      userId,
      candidate.category,
      {
        title: candidate.title,
        message: candidate.message,
        url: candidate.url,
        tag: candidate.tag,
      },
      {
        persist: true,
        veiculoId: vehicleId,
        preferences: pref,
      },
    )
    sent += pushRes.sent
  }

  return {
    evaluated: candidates.length,
    created,
    sent,
  }
}

export async function processDailyPushCycle(
  supabase: SupabaseClient<Database>,
  options: { mode?: 'hourly' | 'daily'; force?: boolean; nowDate?: Date } = {},
): Promise<DailyCycleSummary> {
  const mode = options.mode === 'hourly' ? 'hourly' : 'daily'
  const force = Boolean(options.force)
  const nowDate = options.nowDate ?? new Date()

  const summary: DailyCycleSummary = {
    mode,
    usersEvaluated: 0,
    vehiclesEvaluated: 0,
    notificationsCreated: 0,
    pushesSent: 0,
  }

  const [{ data: vehicles }, { data: prefs }, { data: deactivatedProfiles }, { data: proProfiles }] =
    await Promise.all([
      supabase.from('veiculos').select('id, user_id'),
      supabase
        .from('notification_preferences')
        .select(
          'user_id, push_enabled, rotinas_periodicas, manutencao_planos, componentes_pneus, documentos_vencimentos, viagens_lembretes, antecedencia_km, antecedencia_docs_dias, horario_preferido, fuso_horario',
        ),
      supabase.from('perfis').select('id').eq('status', 'desativada'),
      supabase
        .from('perfis')
        .select('id, pro_ate')
        .eq('plano', 'pro')
        .not('pro_ate', 'is', null),
    ])

  const deactivatedSet = new Set((deactivatedProfiles ?? []).map((p) => p.id))
  const prefMap = new Map<string, Omit<NotificationPreferences, 'user_id'>>()
  for (const p of prefs ?? []) {
    prefMap.set(p.user_id, p)
  }

  const proAteMap = new Map<string, string>()
  for (const pro of proProfiles ?? []) {
    if (!deactivatedSet.has(pro.id) && pro.pro_ate) {
      proAteMap.set(pro.id, pro.pro_ate)
    }
  }

  const vehiclesByUser = new Map<string, string[]>()
  for (const v of vehicles ?? []) {
    if (deactivatedSet.has(v.user_id)) {
      continue
    }
    const list = vehiclesByUser.get(v.user_id) ?? []
    list.push(v.id)
    vehiclesByUser.set(v.user_id, list)
  }

  const allUserIds = new Set<string>([...vehiclesByUser.keys(), ...proAteMap.keys()])

  for (const uid of allUserIds) {
    const userPref = prefMap.get(uid) ?? { ...DEFAULT_NOTIFICATION_PREFERENCES }

    if (mode === 'hourly' && !force) {
      if (!isUserPreferredHourNow(userPref.horario_preferido, userPref.fuso_horario, nowDate)) {
        continue
      }
    }

    summary.usersEvaluated++

    const vehicleIds = vehiclesByUser.get(uid) ?? []
    for (const vid of vehicleIds) {
      summary.vehiclesEvaluated++
      const res = await evaluateAndDispatchVehicleAlerts(supabase, uid, vid, {
        preferences: userPref,
        nowDate,
      })
      summary.notificationsCreated += res.created
      summary.pushesSent += res.sent
    }

    const proAteIso = proAteMap.get(uid)
    if (proAteIso) {
      const todayIso = formatTodayIsoInTimezone(userPref.fuso_horario, nowDate)
      const proAlert = buildProExpirationAlertCandidate({
        userId: uid,
        proAteIso,
        todayIso,
      })
      if (proAlert) {
        const { data: existingLog } = await supabase
          .from('notification_dispatch_log')
          .select('id')
          .eq('dedupe_key', proAlert.dedupeKey)
          .maybeSingle()

        if (!existingLog) {
          const { error: logErr } = await supabase.from('notification_dispatch_log').insert({
            user_id: uid,
            veiculo_id: null,
            dedupe_key: proAlert.dedupeKey,
            category: 'system',
          })

          if (!logErr) {
            summary.notificationsCreated++
            const pushRes = await sendPushToUser(
              supabase,
              uid,
              'system',
              {
                title: proAlert.title,
                message: proAlert.message,
                url: proAlert.url,
                tag: proAlert.tag,
              },
              { persist: true, preferences: userPref },
            )
            summary.pushesSent += pushRes.sent
          }
        }
      }
    }
  }

  return summary
}

