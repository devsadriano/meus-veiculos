import { DEFAULT_NOTIFICATION_PREFERENCES } from '~/utils/pushNotifications'
import { requireAuthUser } from '../../utils/pushService'

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const num = Number(val)
  if (!Number.isFinite(num)) {
    return fallback
  }
  return Math.min(max, Math.max(min, Math.round(num)))
}

export default defineEventHandler(async (event) => {
  const { user, supabase } = await requireAuthUser(event)
  const body = await readBody(event).catch(() => ({}))

  const fuso =
    typeof body?.fuso_horario === 'string' && body.fuso_horario.trim()
      ? body.fuso_horario.trim().slice(0, 60)
      : DEFAULT_NOTIFICATION_PREFERENCES.fuso_horario

  const payload = {
    user_id: user.id,
    push_enabled:
      body?.push_enabled !== undefined
        ? Boolean(body.push_enabled)
        : DEFAULT_NOTIFICATION_PREFERENCES.push_enabled,
    rotinas_periodicas:
      body?.rotinas_periodicas !== undefined
        ? Boolean(body.rotinas_periodicas)
        : DEFAULT_NOTIFICATION_PREFERENCES.rotinas_periodicas,
    manutencao_planos:
      body?.manutencao_planos !== undefined
        ? Boolean(body.manutencao_planos)
        : DEFAULT_NOTIFICATION_PREFERENCES.manutencao_planos,
    componentes_pneus:
      body?.componentes_pneus !== undefined
        ? Boolean(body.componentes_pneus)
        : DEFAULT_NOTIFICATION_PREFERENCES.componentes_pneus,
    documentos_vencimentos:
      body?.documentos_vencimentos !== undefined
        ? Boolean(body.documentos_vencimentos)
        : DEFAULT_NOTIFICATION_PREFERENCES.documentos_vencimentos,
    viagens_lembretes:
      body?.viagens_lembretes !== undefined
        ? Boolean(body.viagens_lembretes)
        : true,
    antecedencia_km: clampInt(
      body?.antecedencia_km,
      50,
      5000,
      DEFAULT_NOTIFICATION_PREFERENCES.antecedencia_km,
    ),
    antecedencia_docs_dias: clampInt(
      body?.antecedencia_docs_dias,
      1,
      90,
      DEFAULT_NOTIFICATION_PREFERENCES.antecedencia_docs_dias,
    ),
    horario_preferido: clampInt(
      body?.horario_preferido,
      0,
      23,
      DEFAULT_NOTIFICATION_PREFERENCES.horario_preferido,
    ),
    fuso_horario: fuso,
    updated_at: new Date().toISOString(),
  }

  const { data, error } = await supabase
    .from('notification_preferences')
    .upsert(payload, { onConflict: 'user_id' })
    .select('*')
    .single()

  if (error) {
    throw createError({ statusCode: 500, message: error.message })
  }

  return { success: true, preferences: data }
})

