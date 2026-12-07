// Dono: define o grupo onde o +18 está liberado. O link aparece nos avisos de +18 bloqueado (comandos e download automático).
//   .setgruponsfw https://chat.whatsapp.com/XXXX     ou, DENTRO do grupo +18 (bot admin): .setgruponsfw
//   .delgruponsfw  → remove        .gruponsfw → mostra o atual
import { nsfwGroupLink } from '../lib/nsfwNotice.js'

let handler = async (m, { conn, text, usedPrefix, command }) => {
    const cmd = command.toLowerCase()
    if (cmd === 'gruponsfw') {
        const l = nsfwGroupLink()
        return m.reply(l ? `🔞 Grupo +18 configurado:\n${l}` : `ℹ️ Ningún grupo +18 configurado.\n\nUsa *${usedPrefix}setgruponsfw <enlace>* (o dentro del grupo +18, sin enlace).`)
    }
    if (cmd === 'delgruponsfw') {
        delete global.db.data.nsfwGroupLink
        return m.reply('✅ Enlace del grupo +18 eliminado.')
    }
    let link = (text || '').match(/https?:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]+/i)?.[0]
    if (!link && m.isGroup) {
        try { link = 'https://chat.whatsapp.com/' + await conn.groupInviteCode(m.chat) } catch {
            throw '❌ No pude generar el enlace de este grupo. El bot debe ser administrador, o envía el enlace: *' + usedPrefix + command + ' https://chat.whatsapp.com/...*'
        }
    }
    if (!link) throw `✳️ Envía el enlace del grupo +18 o usa el comando dentro de él.\n\nEjemplo: *${usedPrefix + command} https://chat.whatsapp.com/XXXX*`
    global.db.data.nsfwGroupLink = link
    m.reply(`✅ Grupo +18 definido:\n${link}\n\nAparece en los avisos de +18 bloqueado.`)
}
handler.help = ['setgruponsfw <enlace>', 'delgruponsfw', 'gruponsfw']
handler.tags = ['owner']
handler.command = ['setgruponsfw', 'delgruponsfw', 'gruponsfw']
handler.rowner = true

export default handler
