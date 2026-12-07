let linkRegex = /chat\.whatsapp\.com\/([0-9A-Za-z]{20,24})/i

let handler = async (m, { conn, text, isOwner, usedPrefix, command }) => {
    if (!isOwner) return global.dfail('owner', m, conn)
    if (!text) return m.reply(`✳️ *Cómo usar:*\n${usedPrefix + command} <enlace del grupo>\n\n*Ejemplo:* ${usedPrefix + command} https://chat.whatsapp.com/Code`)

    let [_, code] = text.match(linkRegex) || []
    if (!code) return m.reply(`❌ Link de convite inválido!`)

    try {
        await conn.groupAcceptInvite(code)
        m.reply(`✅ *¡Éxito!* El bot entró al grupo.`)
    } catch (e) {
        m.reply(`❌ Ocurrió un error al entrar al grupo: ${e.message || e}`)
    }
}

handler.help = ['join <enlace>']
handler.tags = ['owner']
handler.command = ['join', 'entrar']

export default handler
