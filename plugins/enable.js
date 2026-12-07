let handler = async (m, { conn, usedPrefix, command, args, isOwner, isAdmin, isROwner }) => {

  let isEnable = /true|enable|(turn)?on|1/i.test(command)
  let chat = global.db.data.chats[m.chat]
  let user = global.db.data.users[m.sender]
  const botJid = conn.user?.jid || (conn.user?.id ? conn.decodeJid(conn.user.id) : '')
  if (botJid && !global.db.data.settings[botJid]) global.db.data.settings[botJid] = {}
  let bot = botJid ? global.db.data.settings[botJid] : {}
  let type = (args[0] || '').toLowerCase()

  if (/^(public|publico|self)$/i.test(command)) {
    type = 'public'
    if (!args[0]) {
      const currentSelf = bot.self || false
      return m.reply(`🤖 *MODO PÚBLICO:*\n\n📌 *Estado:* ${currentSelf ? '🔴 *Desactivado (Privado / Self)*' : '🟢 *Activado (Público)*'}\n\n*Cómo cambiarlo:*\n• *${usedPrefix + command} on* -> Activa el modo público (todos pueden usarlo)\n• *${usedPrefix + command} off* -> Activa el modo privado (solo el dueño)`)
    }
    isEnable = /true|enable|(turn)?on|1/i.test(args[0] || '')
  }

  let isAll = false, isUser = false

  const checkState = (current) => {
    if (isEnable && current) return `⚠️ ¡*${type.toUpperCase()}* ya está *Activado* en este grupo!`
    if (!isEnable && !current) return `⚠️ ¡*${type.toUpperCase()}* ya está *Desactivado* en este grupo!`
    return null
  }

  let statusMsg = null

  switch (type) {
    case 'welcome':
    case 'bv':
    case 'bienvenida':
      if (m.isGroup && !isAdmin) return global.dfail('admin', m, conn)
      if (!m.isGroup && !isOwner) return global.dfail('group', m, conn)
      statusMsg = checkState(chat.welcome)
      if (statusMsg) return m.reply(statusMsg)
      chat.welcome = isEnable
      break

    case 'detect':
    case 'detector':
      if (m.isGroup && !isAdmin) return global.dfail('admin', m, conn)
      if (!m.isGroup && !isOwner) return global.dfail('group', m, conn)
      statusMsg = checkState(chat.detect)
      if (statusMsg) return m.reply(statusMsg)
      chat.detect = isEnable
      break

    case 'antidelete':
    case 'delete':
      if (m.isGroup && !(isAdmin || isOwner)) return global.dfail('admin', m, conn)

      statusMsg = checkState(chat.delete === false)
      if (statusMsg) return m.reply(statusMsg)
      chat.delete = !isEnable
      break

    case 'document':
    case 'documento':
      if (m.isGroup && !(isAdmin || isOwner)) return global.dfail('admin', m, conn)
      statusMsg = checkState(chat.useDocument)
      if (statusMsg) return m.reply(statusMsg)
      chat.useDocument = isEnable
      break

    case 'public':
    case 'publico':
    case 'self':
      isAll = true
      if (!isROwner && !isOwner) return global.dfail('rowner', m, conn)
      const currentSelf = bot.self || false
      statusMsg = checkState(!currentSelf)
      if (statusMsg) return m.reply(statusMsg.replace('en este grupo', 'en el bot'))
      bot.self = !isEnable
      console.log(`[self] modo ${isEnable ? 'público' : 'PRIVADO'} em ${botJid} por ${m.sender}`)
      if (global.db && typeof global.db.write === 'function') {
        await global.db.write().catch(() => {})
      }
      break

    case 'antilink':
    case 'antilinkwa':
    case 'antilinkwha':
      if (m.isGroup && !(isAdmin || isOwner)) return global.dfail('admin', m, conn)
      statusMsg = checkState(chat.antiLink)
      if (statusMsg) return m.reply(statusMsg)
      chat.antiLink = isEnable
      break

    case 'captcha':
      if (m.isGroup && !(isAdmin || isOwner)) return global.dfail('admin', m, conn)
      statusMsg = checkState(chat.captcha)
      if (statusMsg) return m.reply(statusMsg)
      chat.captcha = isEnable
      break

    case 'antibotclone':
      if (m.isGroup && !(isAdmin || isOwner)) return global.dfail('admin', m, conn)
      statusMsg = checkState(chat.antiBotClone)
      if (statusMsg) return m.reply(statusMsg)
      chat.antiBotClone = isEnable
      break

    case 'nsfw':
    case '+18':
      if (m.isGroup && !(isAdmin || isOwner)) return global.dfail('admin', m, conn)
      statusMsg = checkState(chat.nsfw)
      if (statusMsg) return m.reply(statusMsg)
      chat.nsfw = isEnable
      break

    case 'autodl':
    case 'autodownload':
      if (m.isGroup && !(isAdmin || isOwner)) return global.dfail('admin', m, conn)
      statusMsg = checkState(chat.autodl)
      if (statusMsg) return m.reply(statusMsg)
      chat.autodl = isEnable
      break

    case 'autolevelup':
      isUser = true
      statusMsg = checkState(user.autolevelup)
      if (statusMsg) return m.reply(statusMsg.replace('en este grupo', 'para ti'))
      user.autolevelup = isEnable
      break

    case 'chatbot':
    case 'autosimi':
      isUser = true
      statusMsg = checkState(user.chatbot)
      if (statusMsg) return m.reply(statusMsg.replace('en este grupo', 'para ti'))
      user.chatbot = isEnable
      break

    case 'restrict':
    case 'restringir':
      isAll = true
      if (!isOwner) return global.dfail('owner', m, conn)
      statusMsg = checkState(bot.restrict)
      if (statusMsg) return m.reply(statusMsg.replace('en este grupo', 'en el bot'))
      bot.restrict = isEnable
      break

    case 'onlypv':
      isAll = true
      if (!isOwner) return global.dfail('owner', m, conn)
      statusMsg = checkState(bot.solopv)
      if (statusMsg) return m.reply(statusMsg.replace('en este grupo', 'en el bot'))
      bot.solopv = isEnable
      break

    case 'antipv':
    case 'sologp':
      isAll = true
      if (!isOwner) return global.dfail('owner', m, conn)
      statusMsg = checkState(bot.sologp)
      if (statusMsg) return m.reply(statusMsg.replace('en este grupo', 'en el bot'))
      bot.sologp = isEnable
      break

    case 'restrictgp':
    case 'aluguel':
      isAll = true
      if (!isOwner) return global.dfail('owner', m, conn)
      statusMsg = checkState(bot.restrictgp)
      if (statusMsg) return m.reply(statusMsg.replace('en este grupo', 'en el bot'))
      bot.restrictgp = isEnable
      break

    case 'botclone':
    case 'bebot':
    case 'subbot':
    case 'clonebot':
      isAll = true
      if (!isOwner) return global.dfail('owner', m, conn)
      statusMsg = checkState(bot.botclone)
      if (statusMsg) return m.reply(statusMsg.replace('en este grupo', 'en el bot'))
      bot.botclone = isEnable
      break

    default:
      if (!/[01]/.test(command)) return m.reply(`
≡ *LISTA DE OPCIONES*

┌─⊷ *ADMIN*
▢ welcome
▢ antilink
▢ detect
▢ document
▢ nsfw
▢ antidelete
▢ captcha
▢ autodl
└─────────────
┌─⊷ *USUARIOS*
▢ autolevelup
▢ chatbot
└─────────────
┌─⊷ *PROPIETARIO*
▢ botclone
▢ antibotclone
▢ public
▢ solopv
▢ sologp
▢ restrictgp
└─────────────

*📌 Ejemplo:*
*${usedPrefix}on* welcome
*${usedPrefix}off* welcome
`.trim(), null, fwc)
      throw false
  }

  m.reply(`
✅ *${type.toUpperCase()}* ahora está *${isEnable ? `Activado` : `Desactivado`}* ${isAll ? `para este bot` : isUser ? 'para ti' : `para este grupo`}
`.trim(), null, fwc)

}
handler.help = ['on', 'off'].map(v => v + ' <opción>')
handler.tags = ['nable']
handler.command = /^((en|dis)able|(tru|fals)e|(turn)?o(n|ff)|[01]|public|publico|self)$/i

export default handler
