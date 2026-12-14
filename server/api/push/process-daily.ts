import { serverSupabaseClient, serverSupabaseServiceRole } from '#supabase/server'
import type { Database } from '~/types/database.types'
import { processDailyPushCycle } from '../../utils/pushService'

export default defineEventHandler(async (event) => {
  const authHeader = getHeader(event, 'authorization') || ''
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''

  const nodeEnv = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env
  const config = useRuntimeConfig()
  const validTokens = [
    config.cronSecret as string | undefined,
    nodeEnv?.CRON_SECRET,
    nodeEnv?.SUPABASE_SECRET_KEY,
    nodeEnv?.SUPABASE_SERVICE_ROLE_KEY,
  ].filter((t): t is string => Boolean(t && t.length > 0))

  const hasValidMachineToken = Boolean(token && validTokens.includes(token))

  if (!hasValidMachineToken) {
    const client = await serverSupabaseClient<Database>(event)
    const {
      data: { user },
      error,
    } = await client.auth.getUser()

    if (error || !user) {
      throw createError({ statusCode: 401, message: 'Autorização necessária.' })
    }

    const { data: perfil } = await client
      .from('perfis')
      .select('is_admin')
      .eq('id', user.id)
      .maybeSingle()

    if (!perfil?.is_admin) {
      throw createError({ statusCode: 403, message: 'Acesso restrito a administradores ou cron.' })
    }
  }

  const query = getQuery(event)
  const mode = query.mode === 'hourly' ? 'hourly' : 'daily'
  const force = query.force === 'true' || query.force === '1'

  const serviceSupabase = await serverSupabaseServiceRole<Database>(event)
  const summary = await processDailyPushCycle(serviceSupabase, { mode, force })

  return {
    success: true,
    ...summary,
  }
})

