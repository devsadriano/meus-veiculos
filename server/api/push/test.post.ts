import { requireAuthUser, sendPushToUser } from '../../utils/pushService'

export default defineEventHandler(async (event) => {
  const { user, supabase } = await requireAuthUser(event)

  const res = await sendPushToUser(
    supabase,
    user.id,
    'system',
    {
      title: '🔔 Notificação de Teste — Meus Veículos',
      message:
        'Tudo certo! Este aparelho já está pronto para avisar sobre calibragem, troca de óleo e revisões.',
      url: '/garagem?tab=manutencao',
      tag: 'test-push',
    },
    { persist: false },
  )

  if (res.sent === 0) {
    throw createError({
      statusCode: 400,
      message: 'Nenhum aparelho ativo encontrado para esta conta. Ative as notificações primeiro.',
    })
  }

  return { success: true, ...res }
})

