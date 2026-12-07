// Dono: define o grupo onde o +18 está liberado. O link aparece nos avisos de +18 bloqueado (comandos e download automático).
//   .setgruponsfw https://chat.whatsapp.com/XXXX     ou, DENTRO do grupo +18 (bot admin): .setgruponsfw
//   .delgruponsfw  → remove        .gruponsfw → mostra o atual
import { nsfwGroupLink } from '../lib/nsfwNotice.js'

let handler = async (m, { conn, text, usedPrefix, command }) => {
    const cmd = command.toLowerCase()
    if (cmd === 'gruponsfw') {
        const l = nsfwGroupLink()
        return m.reply(l ? `🔞 Grupo +18 configurado:\n${l}` : `ℹ️ Nenhum grupo +18 configurado.\n\nUse *${usedPrefix}setgruponsfw <link>* (ou dentro do grupo +18, sem link).`)
    }
    if (cmd === 'delgruponsfw') {
        delete global.db.data.nsfwGroupLink
        return m.reply('✅ Link do grupo +18 removido.')
    }
    let link = (text || '').match(/https?:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]+/i)?.[0]
    if (!link && m.isGroup) {
        try { link = 'https://chat.whatsapp.com/' + await conn.groupInviteCode(m.chat) } catch {
            throw '❌ Não consegui gerar o link deste grupo. O bot precisa ser administrador, ou envie o link: *' + usedPrefix + command + ' https://chat.whatsapp.com/...*'
        }
    }
    if (!link) throw `✳️ Envie o link do grupo +18 ou use o comando dentro dele.\n\nExemplo: *${usedPrefix + command} https://chat.whatsapp.com/XXXX*`
    global.db.data.nsfwGroupLink = link
    m.reply(`✅ Grupo +18 definido:\n${link}\n\nEle aparece nos avisos de +18 bloqueado.`)
}
handler.help = ['setgruponsfw <enlace>', 'delgruponsfw', 'gruponsfw']
handler.tags = ['owner']
handler.command = ['setgruponsfw', 'delgruponsfw', 'gruponsfw']
handler.rowner = true

export default handler
