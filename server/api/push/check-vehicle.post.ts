import { evaluateAndDispatchVehicleAlerts, requireAuthUser } from '../../utils/pushService'

export default defineEventHandler(async (event) => {
  const { user, supabase } = await requireAuthUser(event)
  const body = await readBody(event).catch(() => ({}))
  const vehicleId = typeof body?.vehicleId === 'string' ? body.vehicleId.trim() : ''

  if (!vehicleId) {
    throw createError({ statusCode: 400, message: 'Informe vehicleId.' })
  }

  const result = await evaluateAndDispatchVehicleAlerts(supabase, user.id, vehicleId)
  return {
    success: true,
    ...result,
  }
})

