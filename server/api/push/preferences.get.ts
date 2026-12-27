import { DEFAULT_NOTIFICATION_PREFERENCES } from '~/utils/pushNotifications'
import { requireAuthUser } from '../../utils/pushService'

export default defineEventHandler(async (event) => {
  const { user, supabase } = await requireAuthUser(event)

  const [{ data: prefs }, { count: activeDevices }] = await Promise.all([
    supabase
      .from('notification_preferences')
      .select(
        'user_id, push_enabled, rotinas_periodicas, manutencao_planos, componentes_pneus, documentos_vencimentos, viagens_lembretes, antecedencia_km, antecedencia_docs_dias, horario_preferido, fuso_horario, updated_at',
      )
      .eq('user_id', user.id)
      .maybeSingle(),
    supabase
      .from('push_subscriptions')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .is('disabled_at', null),
  ])

  return {
    preferences: prefs || {
      user_id: user.id,
      ...DEFAULT_NOTIFICATION_PREFERENCES,
    },
    activeDevices: activeDevices || 0,
  }
})

