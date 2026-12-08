let handler = async (m, { conn }) => {
  let who = m.quoted ? m.quoted.sender : m.mentionedJid && m.mentionedJid[0] ? m.mentionedJid[0] : m.fromMe ? conn.user.jid : m.sender
  // Marcação de verdade (@usuário + mentions), igual ao .profile/.bal. Antes usava só o nome do contato e, quando o
  // contato não estava salvo (usuários @lid), saía o número do LID em texto puro ("Gay : 109333408952530").
  let jid = String(who).replace(/:\d+@/, '@')
  let tag = '@' + jid.split('@')[0]
  conn.sendFile(m.chat, global.API('https://some-random-api.com', '/canvas/gay', {
    avatar: await conn.profilePictureUrl(who, 'image').catch(_ => 'https://i.ibb.co/1ZxrXKJ/avatar-contact.jpg'),
  }), 'gay.png', `🏳️‍🌈  *Gay :* ${tag}\n\nQuem quer violar a este gayzao ?`, m, null, { ...fwc, mentions: [jid] })
}

handler.help = ['gay @user']
handler.tags = ['fun']
handler.command = ['gay']

export default handler
