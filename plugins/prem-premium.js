import { isPremiumActive, formatRemaining } from '../lib/premHelper.js'
let handler = async (m, { conn, usedPrefix, command }) => {
    let user = global.db.data.users[m.sender]
    let ownerNumber = Array.isArray(global.owner[0]) ? global.owner[0][0] : global.owner[0]
    let isPrem = isPremiumActive(user)
    let remainingTime = ''

    // dono e números fixos em global.prems também são premium (permanente)
    const phone = String(await conn.getJid(m.sender, m.chat).catch(() => m.sender)).split('@')[0].split(':')[0]
    const isFixed = phone && (phone === String(conn.user?.jid || '').split('@')[0].split(':')[0]
        || global.owner.some(v => String(Array.isArray(v) ? v[0] : v).replace(/\D/g, '') === phone)
        || global.prems.some(v => String(v).replace(/\D/g, '') === phone))

    if (isFixed) {
        isPrem = true
        remainingTime = 'permanente'
    } else if (isPrem) {
        remainingTime = formatRemaining(user.premiumTime)
    } else if (user?.prem) {
        user.prem = false // venceu
    }

    let text = `
👑 *ESTADO PREMIUM / VIP*

📌 *Usuario:* @${m.sender.split`@`[0]}
💠 *Estado:* ${isPrem ? '🟢 *ACTIVO*' : '🔴 *INACTIVO*'}
${isPrem ? `⏳ *Validez:* ${remainingTime}` : `
💎 *Ventajas Premium:*
• Comandos exclusivos sin restricción
• Diamantes infinitos para funciones especiales
• Prioridad en el uso del bot

Para adquirir Premium, contacta al propietario:
📞 *wa.me/${ownerNumber}*`}
`.trim()

    await conn.reply(m.chat, text, m, { mentions: [m.sender] })
}

handler.help = ['premium', 'prem']
handler.tags = ['prem']
handler.command = ['premium', 'prem', 'vip']

export default handler
