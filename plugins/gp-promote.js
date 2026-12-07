let handler = async (m, { conn, args, usedPrefix, command, isAdmin, isOwner }) => {
    if (!isAdmin && !isOwner) return dfail('admin', m, conn)

    let user = m.mentionedJid[0] || (m.quoted ? m.quoted.sender : null)
    if (!user) throw `✳️ Menciona al miembro o responde a un mensaje suyo\n\n📌 Ejemplo: *${usedPrefix + command}* @user`

    let groupMetadata = await (conn.getGroupMetadata ? conn.getGroupMetadata(m.chat) : conn.groupMetadata(m.chat))
    let participant = groupMetadata.participants.find(p => p.id === user)

    if (!participant) throw `❎ ¡Ese usuario no está en el grupo!`

    let isTargetAdmin = participant.admin === 'admin' || participant.admin === 'superadmin'

    if (command === 'promote' || command === 'promover') {
        if (isTargetAdmin) throw `⚠️ ¡@${user.split('@')[0]} ya es administrador!`
        await conn.groupParticipantsUpdate(m.chat, [user], 'promote')
        m.reply(`✅ ¡@${user.split('@')[0]} fue promovido a administrador! 🛡️`, null, { mentions: [user] })
    } else {
        if (!isTargetAdmin) throw `⚠️ ¡@${user.split('@')[0]} ya no es administrador!`
        await conn.groupParticipantsUpdate(m.chat, [user], 'demote')
        m.reply(`✅ ¡@${user.split('@')[0]} fue degradado! ⬇️`, null, { mentions: [user] })
    }
}
handler.help = ['promote @user', 'demote @user']
handler.tags = ['group']
handler.command = ['promote', 'promover', 'demote', 'rebaixar']
handler.group = true
handler.botAdmin = true

export default handler
