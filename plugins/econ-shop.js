let handler = async (m, { conn, usedPrefix, command, args }) => {

  m.reply(`
┌───⊷ *TIENDA* ⊶
▢ _01_ - Diamante = 200🪙
▢ _02_ - Premium (10💎 por hora)
   • 1h = 10💎
   • 1d = 240💎
   • 1w (semana) = 1.680💎
   • 1mes (30 días) = 7.200💎
   • 1a (año) = 87.600💎
   • perm (permanente) = 438.000💎
└──────────────

Puedes comprar usando *${usedPrefix}buy* <ID> <monto>

📌 Ejemplo:
*${usedPrefix}buy* 01 20
*${usedPrefix}buy* 02 1h
*${usedPrefix}buy* 02 1mes
*${usedPrefix}buy* 02 perm
  `, null, fwc)
}
handler.help = ['shop']
handler.tags = ['econ']
handler.command = ['shop', 'tienda']

export default handler
