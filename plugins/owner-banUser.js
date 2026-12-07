import { setUserBanned } from '../lib/banHelper.js'

let handler = async (m, { conn, text, usedPrefix, command }) => {
    let user
    if (m.quoted) {
        user = m.quoted.sender
    } else if (m.mentionedJid && m.mentionedJid[0]) {
        user = m.mentionedJid[0]
    } else if (text) {
        let txt = text.replace(/[^0-9]/g, '')
        if (txt) user = txt + '@s.whatsapp.net'
    }

    if (!user) {
        return m.reply(`✳️ Menciona al usuario o responde a uno de sus mensajes\n\n📌 Ejemplo: ${usedPrefix + command} @user`)
    }

    const { displayJid, changed } = await setUserBanned(conn, user, m.isGroup ? m.chat : undefined, true)
    let number = displayJid.split('@')[0]
    if (!changed) {
        return conn.reply(m.chat, `⚠️ YA ESTABA BANEADO\n\n───────────\n@${number} ya estaba baneado, no se cambió nada.`, m, { mentions: [displayJid] })
    }
    conn.reply(m.chat, `✅ BANEADO\n\n───────────\n¡@${number} ya no podrá usar mis comandos!`, m, { mentions: [displayJid] })
}
handler.help = ['ban @user']
handler.tags = ['owner']
handler.command = ['ban']
handler.rowner = true

export default handler
