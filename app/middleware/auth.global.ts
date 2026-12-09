const PUBLIC_ROUTES = ['/bem-vindo', '/login', '/confirm']

export default defineNuxtRouteMiddleware((to) => {
  if (PUBLIC_ROUTES.some((route) => to.path === route || to.path.startsWith(`${route}/`))) {
    return
  }

  const session = useSupabaseSession()
  if (session.value) {
    return
  }

  if (import.meta.client && !navigator.onLine) {
    const { hydratePersistedUserId } = useOfflineUserId()
    const persistedUid = hydratePersistedUserId()
    if (persistedUid) {
      return
    }
  }

  if (to.path === '/') {
    return navigateTo('/bem-vindo')
  }

  const redirectInfo = useSupabaseCookieRedirect()
  redirectInfo.path.value = to.fullPath
  return navigateTo('/login')
})

