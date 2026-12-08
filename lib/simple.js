import path, { join } from 'path'
import chalk from 'chalk'
import fetch from 'node-fetch'
import fs from 'fs'
import util from 'util'
import { exec } from 'child_process'
import { fileTypeFromBuffer } from 'file-type'
import { format } from 'util'
import { fileURLToPath } from 'url'
import store from './store.js'
import { applyOfflineCatchupFix } from './waConnectionFixes.js'

const execAsync = util.promisify(exec)
const __dirname = path.dirname(fileURLToPath(import.meta.url))

const baileys = await import('@whiskeysockets/baileys')

const {
    default: _makeWaSocket,
    makeWALegacySocket,
    proto,
    downloadContentFromMessage,
    jidDecode,
    areJidsSameUser,
    generateForwardMessageContent,
    generateWAMessageFromContent,
    WAMessageStubType,
    extractMessageContent,
    prepareWAMessageMedia
} = baileys

export function makeWASocket(connectionOptions, options = {}) {

    let conn = (global.opts['legacy'] ? makeWALegacySocket : _makeWaSocket)(connectionOptions)

    let sock = Object.defineProperties(conn, {
        chats: {
            value: { ...(options.chats || {}) },
            writable: true
        },
        _groupMetadataCache: {
            value: new Map(),
            writable: true
        },
        getGroupMetadata: {
            async value(jid) {
                const now = Date.now()
                const cached = this._groupMetadataCache.get(jid)
                if (cached && (now - cached.ts) < 60000) return cached.data
                const shared = global.groupMetaCache?.get(jid)
                if (shared) {
                    this._groupMetadataCache.set(jid, { data: shared, ts: now })
                    return shared
                }
                try {
                    const data = await this.groupMetadata(jid)
                    this._groupMetadataCache.set(jid, { data, ts: now })
                    if (data) global.groupMetaCache?.set(jid, data)
                    return data
                } catch (e) {
                    if (e?.message?.includes('rate-overlimit') || e?.data === 429) {
                        if (cached?.data) return cached.data
                    }
                    return cached?.data || null
                }
            }
        },

        logger: {
            get() {
                return {
                    info(...args) {
                        console.log(
                            chalk.bold.bgRgb(51, 204, 51)('INFO '),
                            `[${chalk.rgb(255, 255, 255)(new Date().toUTCString())}]:`,
                            chalk.cyan(format(...args))
                        )
                    },
                    error(...args) {
                        console.log(
                            chalk.bold.bgRgb(247, 38, 33)('ERROR '),
                            `[${chalk.rgb(255, 255, 255)(new Date().toUTCString())}]:`,
                            chalk.rgb(255, 38, 0)(format(...args))
                        )
                    },
                    warn(...args) {
                        console.log(
                            chalk.bold.bgRgb(255, 153, 0)('WARNING '),
                            `[${chalk.rgb(255, 255, 255)(new Date().toUTCString())}]:`,
                            chalk.redBright(format(...args))
                        )
                    },
                    trace(...args) {
                        console.log(
                            chalk.grey('TRACE '),
                            `[${chalk.rgb(255, 255, 255)(new Date().toUTCString())}]:`,
                            chalk.white(format(...args))
                        )
                    },
                    debug(...args) {
                        console.log(
                            chalk.bold.bgRgb(66, 167, 245)('DEBUG '),
                            `[${chalk.rgb(255, 255, 255)(new Date().toUTCString())}]:`,
                            chalk.white(format(...args))
                        )
                    }
                }
            },
            enumerable: true
        },

        getFile: {

            async value(PATH, saveToFile = false) {
                let res, filename
                let localFile = null
                if (typeof PATH === 'string') {
                    if (fs.existsSync(PATH)) localFile = PATH
                    else if (fs.existsSync(join(process.cwd(), PATH))) localFile = join(process.cwd(), PATH)
                    else if (fs.existsSync(join(__dirname, '../', PATH))) localFile = join(__dirname, '../', PATH)
                    else if (fs.existsSync(join(__dirname, '../src', path.basename(PATH)))) localFile = join(__dirname, '../src', path.basename(PATH))
                }
                const data = Buffer.isBuffer(PATH) ? PATH : PATH instanceof ArrayBuffer ? PATH.toBuffer() : /^data:.*?\/.*?;base64,/i.test(PATH) ? Buffer.from(PATH.split`,`[1], 'base64') : /^https?:\/\//.test(PATH) ? await (res = await fetch(PATH, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36' } })).buffer() : localFile ? (filename = localFile, fs.readFileSync(localFile)) : Buffer.alloc(0)
                if (!Buffer.isBuffer(data) || data.length === 0) throw new TypeError(`Arquivo não encontrado ou buffer inválido: ${PATH}`)
                const type = await fileTypeFromBuffer(data) || {
                    mime: 'application/octet-stream',
                    ext: '.bin'
                }
                let isTempFile = false
                if (data && saveToFile && !localFile) {
                    filename = join(__dirname, '../tmp/' + new Date * 1 + '.' + type.ext)
                    await fs.promises.writeFile(filename, data)
                    isTempFile = true
                }
                return {
                    res,
                    filename,
                    ...type,
                    data,
                    deleteFile() {
                        return isTempFile && filename && !localFile && fs.promises.unlink(filename)
                    }
                }
            },
            enumerable: true
        },

 sendFile: {
async value(jid, path, filename = '', caption = '', quoted = null, ptt = false, options = {}) {

  let type = await conn.getFile(path, true)
  let { res, data: file, filename: pathFile } = type

  if (!file || !file.length) throw '❌ Archivo vacío'

  if (res && res.status !== 200) {
    try { throw { json: JSON.parse(file.toString()) } }
    catch (e) { if (e.json) throw e.json }
  }

  let opt = { ...options }
  let q = quoted || options.quoted || null

  let mtype = 'document'
  let mimetype = options.mimetype || type.mime || 'application/octet-stream'

  if (options.asDocument) {
    mtype = 'document'
  } else if (options.asSticker) {
    mtype = 'sticker'
  } else if (options.asImage || /image\/(jpeg|png|jpg|gif|bmp)/i.test(mimetype)) {
    mtype = 'image'
  } else if (/webp/i.test(mimetype)) {
    if (caption || options.caption || (filename && !filename.endsWith('.webp')) || options.asImage) {
      mtype = 'image'
    } else {
      mtype = 'sticker'
    }
  } else if (options.asVideo || /video/i.test(mimetype)) {
    mtype = 'video'
  } else if (options.asAudio || /audio/i.test(mimetype)) {
    mtype = 'audio'
  } else if (/image/i.test(mimetype)) {
    mtype = 'image'
  }

if (mtype === 'audio') {

  if (/ogg/i.test(mimetype)) {
    mimetype = 'audio/ogg; codecs=opus'
  } else if (/mp4|m4a/i.test(mimetype)) {
    mimetype = 'audio/mp4'
  } else {
    mimetype = 'audio/mpeg'
  }

  if (typeof options.ptt !== 'undefined') {
    opt.ptt = options.ptt
  } else if (typeof ptt !== 'undefined') {
    opt.ptt = ptt
  } else {
    opt.ptt = false
  }
}

  delete opt.asSticker
  delete opt.asDocument
  delete opt.asImage
  delete opt.asVideo
  delete opt.asAudio

  if (mtype === 'image') {
    if (/webp/i.test(mimetype) || (Buffer.isBuffer(file) && file.slice(0, 4).toString() === 'RIFF')) {
      try {
        const sharp = (await import('sharp')).default
        file = await sharp(file).jpeg({ quality: 92 }).toBuffer()
        mimetype = 'image/jpeg'
      } catch (e) {
        console.error('Erro ao converter webp para jpeg no sendFile:', e.message)
      }
    }
  }

  if (mtype === 'video' && pathFile && fs.existsSync(pathFile)) {
    try {
      const { stdout } = await execAsync(`ffprobe -v error -select_streams v:0 -show_entries stream=codec_name -of default=noprint_wrappers=1:nokey=1 "${pathFile}"`).catch(() => ({ stdout: '' }))
      const codec = stdout ? stdout.trim().toLowerCase() : ''
      if (codec) {
        const readyPath = join(__dirname, '../tmp/ready_' + Date.now() + '.mp4')
        const cmd = (codec === 'h264' || codec === 'h264(high)')
          ? `ffmpeg -y -i "${pathFile}" -c copy -movflags +faststart "${readyPath}"`
          : `ffmpeg -y -i "${pathFile}" -c:v libx264 -preset veryfast -crf 27 -pix_fmt yuv420p -vf "scale=trunc(iw/2)*2:trunc(ih/2)*2" -c:a aac -b:a 128k -movflags +faststart "${readyPath}"`
        await execAsync(cmd, { timeout: 240000 })
        if (fs.existsSync(readyPath)) {
          file = await fs.promises.readFile(readyPath)
          mimetype = 'video/mp4'
          try { fs.unlinkSync(readyPath) } catch (_) {}
        }
      }
    } catch (vErr) {
      console.error('Erro ao sanitizar video no sendFile:', vErr.message)
    }

    if (file && file.length > 60 * 1024 * 1024) {
      mtype = 'document'
      mimetype = 'video/mp4'
    }
  }

  let message = {
    ...opt,
    caption: caption || options.caption || '',
    mimetype,
    fileName: filename || pathFile || 'file'
  }

  if (Buffer.isBuffer(file)) {
    message[mtype] = file
  } else if (typeof file === 'string') {
    message[mtype] = { url: file }
  } else {
    throw '❌ Tipo de archivo no soportado'
  }

  try {
    return await conn.sendMessage(jid, message, { quoted: q })
  } finally {
    if (type && typeof type.deleteFile === 'function') {
      try { await type.deleteFile() } catch (_) {}
    }
  }
},
enumerable: true
},

        sendContact: {

    async value(jid, data, quoted, options) {
        if (!Array.isArray(data[0]) && typeof data[0] === 'string') data = [data];
        let contacts = [];

        for (let [number, name, numberowner, gmail, instagram, onum] of data) {
            number = number.replace(/[^0-9]/g, '');
            let njid = number + '@s.whatsapp.net';

            let vcard = `
BEGIN:VCARD
VERSION:3.0
N:Sy;Bot;;;
FN:${name}
item.ORG:Creator Bot
item1.TEL;waid=${numberowner}:${numberowner}@s.whatsapp.net
item1.X-ABLabel:${onum}
item2.EMAIL;type=INTERNET:${gmail}
item2.X-ABLabel:Email
item5.URL:${instagram}
item5.X-ABLabel:Website
END:VCARD
            `.trim();

            contacts.push({ vcard, displayName: name });
        }

        return await conn.sendMessage(jid, {
            ...options,
            contacts: {
                ...options,
                displayName: contacts.length >= 2 ? `${contacts.length} contactos` : contacts[0].displayName || null,
                contacts,
            }
        }, { quoted, ...options });
    },
    enumerable: true
},

        reply: {

            value(jid, text = '', quoted, options) {
                return Buffer.isBuffer(text) ? conn.sendFile(jid, text, 'file', '', quoted, false, options) : conn.sendMessage(jid, { ...options, text }, { quoted, ...options })
            }
        },

sendButton: {
  async value(jid, text = '', footer = '', quoted, buttons = [], options = {}) {

    const dynamicButtons = buttons.map(btn => ({
      name: "quick_reply",
      buttonParamsJson: JSON.stringify({
        display_text: btn[0],
        id: btn[1]
      })
    }))

    const message = {
      viewOnceMessage: {
        message: {
          interactiveMessage: {
            body: { text },
            footer: { text: footer || '' },
            header: { hasMediaAttachment: false },
            nativeFlowMessage: {
              buttons: dynamicButtons
            }
          }
        }
      }
    }

    const msg = generateWAMessageFromContent(jid, message, { quoted })

    return await conn.relayMessage(jid, msg.message, {
      messageId: msg.key.id,
      ...options
    })
  }
},

    updateProfileStatus: {
    async value(status) {
        return conn.query({
            tag: 'iq',
            attrs: {
                to: 's.whatsapp.net',
                type: 'set',
                xmlns: 'status',
            },
            content: [
                {
                    tag: 'status',
                    attrs: {},
                    content: Buffer.from(status, 'utf-8')
                }
            ]
        })
        }
    },

   sendPayment: {
    async value(jid, amount, currency, text = '', from, options) {
	const requestPaymentMessage = { amount: {
            currencyCode: currency || 'USD',
            offset: 0,
            value: amount || 9.99
        },
        expiryTimestamp: 0,
        amount1000: (amount || 9.99) * 1000,
        currencyCodeIso4217: currency || 'USD',
        requestFrom: from || '0@s.whatsapp.net',
        noteMessage: {
            extendedTextMessage: {
                text: text || 'Example Payment Message'
            }
        },
        //background: !!image ? file : undefined
    };
    return conn.relayMessage(jid, { requestPaymentMessage }, { ...options });
}
},

        loadingMsg: {
    async value(jid, loamsg, loamsgEdit, loadingMessages, quoted, options ) {
    let { key } = await conn.sendMessage(jid, { text: loamsg, ...options }, { quoted });

    for (let i = 0; i < loadingMessages.length; i++) {
      await conn.sendMessage(jid, { text: loadingMessages[i], edit: key , ...options}, { quoted });
    }
    await conn.sendMessage(jid, { text: loamsgEdit, edit: key, ...options }, { quoted });
  }
  },

        cMod: {

            value(jid, message, text = '', sender = conn.user.jid, options = {}) {
                if (options.mentions && !Array.isArray(options.mentions)) options.mentions = [options.mentions]
                let copy = message.toJSON()
                delete copy.message.messageContextInfo
                delete copy.message.senderKeyDistributionMessage
                let mtype = Object.keys(copy.message)[0]
                let msg = copy.message
                let content = msg[mtype]
                if (typeof content === 'string') msg[mtype] = text || content
                else if (content.caption) content.caption = text || content.caption
                else if (content.text) content.text = text || content.text
                if (typeof content !== 'string') {
                    msg[mtype] = { ...content, ...options }
                    msg[mtype].contextInfo = {
                        ...(content.contextInfo || {}),
                        mentionedJid: options.mentions || content.contextInfo?.mentionedJid || []
                    }
                }
                if (copy.participant) sender = copy.participant = sender || copy.participant
                else if (copy.key.participant) sender = copy.key.participant = sender || copy.key.participant
                if (copy.key.remoteJid.includes('@s.whatsapp.net')) sender = sender || copy.key.remoteJid
                else if (copy.key.remoteJid.includes('@broadcast')) sender = sender || copy.key.remoteJid
                copy.key.remoteJid = jid
                copy.key.fromMe = areJidsSameUser(sender, conn.user.id) || false
                return proto.WebMessageInfo.fromObject(copy)
            },
            enumerable: true
        },

        copyNForward: {

            async value(jid, message, forwardingScore = true, options = {}) {
                let vtype
                if (options.readViewOnce && message.message.viewOnceMessage?.message) {
                    vtype = Object.keys(message.message.viewOnceMessage.message)[0]
                    delete message.message.viewOnceMessage.message[vtype].viewOnce
                    message.message = proto.Message.fromObject(
                        JSON.parse(JSON.stringify(message.message.viewOnceMessage.message))
                    )
                    message.message[vtype].contextInfo = message.message.viewOnceMessage.contextInfo
                }
                let mtype = Object.keys(message.message)[0]
                let m = generateForwardMessageContent(message, !!forwardingScore)
                let ctype = Object.keys(m)[0]
                if (forwardingScore && typeof forwardingScore === 'number' && forwardingScore > 1) m[ctype].contextInfo.forwardingScore += forwardingScore
                m[ctype].contextInfo = {
                    ...(message.message[mtype].contextInfo || {}),
                    ...(m[ctype].contextInfo || {})
                }
                m = generateWAMessageFromContent(jid, m, {
                    ...options,
                    userJid: conn.user.jid
                })
                await conn.relayMessage(jid, m.message, { messageId: m.key.id, additionalAttributes: { ...options } })
                return m
            },
            enumerable: true
        },

downloadM: {

            async value(m, type, saveToFile) {
                let filename
                if (!m || !(m.url || m.directPath)) return Buffer.alloc(0)
                const stream = await downloadContentFromMessage(m, type)
                let buffer = Buffer.from([])
                for await (const chunk of stream) {
                    buffer = Buffer.concat([buffer, chunk])
                }
                if (saveToFile) ({ filename } = await conn.getFile(buffer, true))
                return saveToFile && fs.existsSync(filename) ? filename : buffer
            },
            enumerable: true
        },

        fakeReply: {

            value(jid, text = '', fakeJid = this.user.jid, fakeText = '', fakeGroupJid, options) {
                return conn.reply(jid, text, { key: { fromMe: areJidsSameUser(fakeJid, conn.user.id), participant: fakeJid, ...(fakeGroupJid ? { remoteJid: fakeGroupJid } : {}) }, message: { conversation: fakeText }, ...options })
            }
        },

        parseMention: {

            value(text = '') {
                return [...text.matchAll(/@([0-9]{5,16}|0)/g)].map(v => v[1] + '@s.whatsapp.net')
            },
            enumerable: true
        },

isLid: {
    value: (() => {
        const cache = new Map()

        return {
            set(key, value, ttlSeconds = 0) {
                const expires = ttlSeconds
                    ? Date.now() + (ttlSeconds * 1000)
                    : 0

                cache.set(key, { value, expires })
                return this
            },

            get(key) {
                const data = cache.get(key)
                if (!data) return undefined

                if (data.expires && Date.now() > data.expires) {
                    cache.delete(key)
                    return undefined
                }

                return data.value
            },

            has(key) {
                return this.get(key) !== undefined
            },

            delete(key) {
                return cache.delete(key)
            },

            clear() {
                cache.clear()
            }
        }
    })(),
    enumerable: true
},

decodeJid: {
    value(jid) {
        if (!jid || typeof jid !== 'string') return jid
        if (/:\d+@/gi.test(jid)) {
            const decode = jidDecode(jid) || {}
            return (decode.user && decode.server)
                ? `${decode.user}@${decode.server}`
                : jid
        }
        return jid
    },
    enumerable: true
},

getJid: {
    async value(sender, groupJid) {
        if (!sender) return sender

        let jid = conn.decodeJid(sender)

        if (!jid.endsWith('@lid')) return jid

        if (!conn.isLid) conn.isLid = new Map()

        if (conn.isLid.has(jid)) {
            const cached = conn.isLid.get(jid)
            if (cached?.endsWith('@s.whatsapp.net')) return conn.decodeJid(cached)
        }

        try {
            const pn = await conn.signalRepository?.lidMapping?.getPNForLID(jid)
            if (pn?.endsWith('@s.whatsapp.net')) {
                conn.isLid.set(jid, conn.decodeJid(pn))
                return conn.decodeJid(pn)
            }
        } catch {}

        if (conn._groupMetadataCache) {
            for (const item of conn._groupMetadataCache.values()) {
                const participants = item?.data?.participants || []
                const participant = participants.find(p =>
                    p.lid === jid || p.id === jid || p.jid === jid
                )
                if (participant) {
                    const resolved = participant.phoneNumber || participant.jid || participant.id
                    if (resolved?.endsWith('@s.whatsapp.net')) {
                        conn.isLid.set(jid, conn.decodeJid(resolved))
                        return conn.decodeJid(resolved)
                    }
                }
            }
        }

        if (groupJid && groupJid.endsWith('@g.us') && typeof conn.getGroupMetadata === 'function') {
            try {
                const metadata = await conn.getGroupMetadata(groupJid)
                const participant = (metadata?.participants || []).find(p =>
                    p.lid === jid || p.id === jid || p.jid === jid
                )
                if (participant) {
                    const resolved = participant.phoneNumber || participant.jid || participant.id
                    if (resolved?.endsWith('@s.whatsapp.net')) {
                        conn.isLid.set(jid, conn.decodeJid(resolved))
                        return conn.decodeJid(resolved)
                    }
                }
            } catch {}
        }

        for (const chat of Object.values(conn.chats || {})) {
            if (!chat?.metadata?.participants) continue

            const participant = chat.metadata.participants.find(p =>
                p.lid === jid ||
                p.id === jid ||
                p.jid === jid
            )

            if (participant) {
                const resolved =
                    participant.phoneNumber ||
                    participant.jid ||
                    participant.id

                if (resolved?.endsWith('@s.whatsapp.net')) {
                    conn.isLid.set(jid, conn.decodeJid(resolved))
                    return conn.decodeJid(resolved)
                }
            }
        }

        return jid
    },
    enumerable: true
},

getNum: {
  async value(jid, chatId = null) {
    if (!jid) return null

    jid = this.decodeJid(jid)

    if (!this.lidCache) this.lidCache = new Map()

    let realJid = jid

    if (jid.endsWith('@lid')) {

      if (this.lidCache.has(jid)) {
        realJid = this.lidCache.get(jid)
      }

      // 2️⃣ signalRepository (más rápido y limpio)
      else {
        try {
          const pn = await this.signalRepository?.lidMapping?.getPNForLID(jid)
          if (pn?.endsWith('@s.whatsapp.net')) {
            this.lidCache.set(jid, pn)
            realJid = pn
          }
        } catch {}

        if (realJid === jid && chatId) {
          try {
            const metadata = await this.getGroupMetadata(chatId)

            for (const p of metadata.participants) {
              if (p.id === jid && p.phoneNumber) {
                this.lidCache.set(jid, p.phoneNumber)
                realJid = p.phoneNumber
                break
              }
            }
          } catch {}
        }
      }
    }

    const clean = realJid
      ? realJid.split('@')[0].split(':')[0]
      : null

    return clean
  },
  enumerable: true
},

getName: {
  async value(jid = '', withoutContact = false) {
    try {
      jid = this.decodeJid(jid)

      if (jid.endsWith('@g.us')) {
        let group = this.chats?.[jid]
        if (group?.subject) return group.subject

        let meta = await this.getGroupMetadata(jid).catch(() => null)
        return meta?.subject || 'Grupo'
      }

      if (jid === this.user?.jid || jid === this.user?.id) {
        return this.user?.name || 'Bot'
      }

      let chat = this.chats?.[jid] || {}
      let contact = this.contacts?.[jid] || {}

      // Usuários @lid que não são contato saíam só com os dígitos do LID. O banco guarda o nome (pushName) de quem já
      // falou com o bot; usa esse nome antes de cair nos dígitos (ignora nome que seja só número).
      const dbNome = (() => {
        const n = global.db?.data?.users?.[jid]?.name
        return (typeof n === 'string' && n.trim() && !/^\d+$/.test(n.trim())) ? n.trim() : null
      })()

      return (
        (!withoutContact && contact.name) ||
        contact.notify ||
        chat.name ||
        chat.notify ||
        dbNome ||
        jid.split('@')[0]
      )

    } catch {
      return jid.split('@')[0]
    }
  }
},

  loadMessage: {

    async value(jid, messageID) {
        try {
            if (!jid || !messageID) return null

            const chat = conn.messages?.[jid]
            if (!chat) return null

            if (chat[messageID]) {
                return chat[messageID]
            }

            for (const key in chat) {
                if (key === messageID || key.startsWith(messageID)) {
                    return chat[key]
                }
            }

            for (const msg of Object.values(chat)) {
                if (msg?.key?.id === messageID) {
                    return msg
                }
            }

            return null

        } catch (e) {
            console.error('loadMessage error:', e)
            return null
        }
    },
    enumerable: true
},

        sendGroupV4Invite: {

            async value(jid, participant, inviteCode, inviteExpiration, groupName = 'unknown subject', caption = 'Invitation to join my WhatsApp group', jpegThumbnail, options = {}) {
                const msg = proto.Message.fromObject({
                    groupInviteMessage: proto.GroupInviteMessage.fromObject({
                        inviteCode,
                        inviteExpiration: parseInt(inviteExpiration) || + new Date(new Date + (3 * 86400000)),
                        groupJid: jid,
                        groupName: (groupName ? groupName : await conn.getName(jid)) || null,
                        jpegThumbnail: Buffer.isBuffer(jpegThumbnail) ? jpegThumbnail : null,
                        caption
                    })
                })
                const message = generateWAMessageFromContent(participant, msg, options)
                await conn.relayMessage(participant, message.message, { messageId: message.key.id, additionalAttributes: { ...options } })
                return message
            },
            enumerable: true
        },
        processMessageStubType: {

            async value(m) {
                if (!m.messageStubType) return
                const chat = conn.decodeJid(m.key.remoteJid || m.message?.senderKeyDistributionMessage?.groupId || '')
                if (!chat || chat === 'status@broadcast') return
                const emitGroupUpdate = (update) => {
                    ev.emit('groups.update', [{ id: chat, ...update }])
                }
                switch (m.messageStubType) {
                    case WAMessageStubType.REVOKE:
                    case WAMessageStubType.GROUP_CHANGE_INVITE_LINK:
                        emitGroupUpdate({ revoke: m.messageStubParameters[0] })
                        break
                    case WAMessageStubType.GROUP_CHANGE_ICON:
                        emitGroupUpdate({ icon: m.messageStubParameters[0] })
                        break
                    default: {
                        console.log({
                            messageStubType: m.messageStubType,
                            messageStubParameters: m.messageStubParameters,
                            type: WAMessageStubType[m.messageStubType]
                        })
                        break
                    }
                }
                const isGroup = chat.endsWith('@g.us')
                if (!isGroup) return
                let chats = conn.chats[chat]
                if (!chats) chats = conn.chats[chat] = { id: chat }
                chats.isChats = true
                const metadata = await (conn.getGroupMetadata ? conn.getGroupMetadata(chat) : conn.groupMetadata(chat)).catch(_ => null)
                if (!metadata) return
                chats.subject = metadata.subject
                chats.metadata = metadata
            }
        },
        insertAllGroup: {
            async value() {
                const groups = await conn.groupFetchAllParticipating().catch(_ => null) || {}
                for (const group in groups) conn.chats[group] = { ...(conn.chats[group] || {}), id: group, subject: groups[group].subject, isChats: true, metadata: groups[group] }
                return conn.chats
            },
        },
        pushMessage: {

            async value(m) {
                if (!m) return
                if (!Array.isArray(m)) m = [m]
                for (const message of m) {
                    try {

                        if (!message) continue
                        if (message.messageStubType && message.messageStubType != WAMessageStubType.CIPHERTEXT) conn.processMessageStubType(message).catch(console.error)
                        const _mtype = Object.keys(message.message || {})
                        const mtype = (!['senderKeyDistributionMessage', 'messageContextInfo'].includes(_mtype[0]) && _mtype[0]) ||
                            (_mtype.length >= 3 && _mtype[1] !== 'messageContextInfo' && _mtype[1]) ||
                            _mtype[_mtype.length - 1]
                        const chat = conn.decodeJid(message.key.remoteJid || message.message?.senderKeyDistributionMessage?.groupId || '')
                        if (message.message?.[mtype]?.contextInfo?.quotedMessage) {

                            let context = message.message[mtype].contextInfo
                            let participant = conn.decodeJid(context.participant)
                            const remoteJid = conn.decodeJid(context.remoteJid || participant)

                            let quoted = message.message[mtype].contextInfo.quotedMessage
                            if ((remoteJid && remoteJid !== 'status@broadcast') && quoted) {
                                let qMtype = Object.keys(quoted)[0]
                                if (qMtype == 'conversation') {
                                    quoted.extendedTextMessage = { text: quoted[qMtype] }
                                    delete quoted.conversation
                                    qMtype = 'extendedTextMessage'
                                }
                                if (!quoted[qMtype].contextInfo) quoted[qMtype].contextInfo = {}
                                quoted[qMtype].contextInfo.mentionedJid = context.mentionedJid || quoted[qMtype].contextInfo.mentionedJid || []
                                const isGroup = remoteJid.endsWith('g.us')
                                if (isGroup && !participant) participant = remoteJid
                                const qM = {
                                    key: {
                                        remoteJid,
                                        fromMe: areJidsSameUser(conn.user.jid, remoteJid),
                                        id: context.stanzaId,
                                        participant,
                                    },
                                    message: JSON.parse(JSON.stringify(quoted)),
                                    ...(isGroup ? { participant } : {})
                                }
                                let qChats = conn.chats[participant]
                                if (!qChats) qChats = conn.chats[participant] = { id: participant, isChats: !isGroup }
                                if (!qChats.messages) qChats.messages = {}
                                if (!qChats.messages[context.stanzaId] && !qM.key.fromMe) qChats.messages[context.stanzaId] = qM
                                let qChatsMessages
                                if ((qChatsMessages = Object.entries(qChats.messages)).length > 40) qChats.messages = Object.fromEntries(qChatsMessages.slice(30, qChatsMessages.length))
                            }
                        }
                        if (!chat || chat === 'status@broadcast') continue
                        const isGroup = chat.endsWith('@g.us')
                        let chats = conn.chats[chat]
                        if (!chats) {
                            if (isGroup) await conn.insertAllGroup().catch(console.error)
                            chats = conn.chats[chat] = { id: chat, isChats: true, ...(conn.chats[chat] || {}) }
                        }
                        let metadata, sender
                        if (isGroup) {
                            if (!chats.subject || !chats.metadata) {
                                metadata = await (conn.getGroupMetadata ? conn.getGroupMetadata(chat) : conn.groupMetadata(chat)).catch(_ => ({})) || {}
                                if (!chats.subject) chats.subject = metadata.subject || ''
                                if (!chats.metadata) chats.metadata = metadata
                            }
                            sender = conn.decodeJid(message.key?.fromMe && conn.user.id || message.participant || message.key?.participant || chat || '')
                            if (sender !== chat) {
                                let chats = conn.chats[sender]
                                if (!chats) chats = conn.chats[sender] = { id: sender }
                                if (!chats.name) chats.name = message.pushName || chats.name || ''
                            }
                        } else if (!chats.name) chats.name = message.pushName || chats.name || ''
                        if (['senderKeyDistributionMessage', 'messageContextInfo'].includes(mtype)) continue
                        chats.isChats = true
                        if (!chats.messages) chats.messages = {}
                        const fromMe = message.key.fromMe || areJidsSameUser(sender || chat, conn.user.id)
                        if (!['protocolMessage'].includes(mtype) && !fromMe && message.messageStubType != WAMessageStubType.CIPHERTEXT && message.message) {
                            delete message.message.messageContextInfo
                            delete message.message.senderKeyDistributionMessage
                            chats.messages[message.key.id] = JSON.parse(JSON.stringify(message))
                            let chatsMessages
                            if ((chatsMessages = Object.entries(chats.messages)).length > 40) chats.messages = Object.fromEntries(chatsMessages.slice(30, chatsMessages.length))
                        }
                    } catch (e) {
                        console.error(e)
                    }
                }
            }
        },
        serializeM: {

            value(m) {
                return smsg(conn, m)
            }
        },
        ...(typeof conn.chatRead !== 'function' ? {
            chatRead: {

                value(jid, participant = conn.user.jid, messageID) {
                    return conn.sendReadReceipt(jid, participant, [messageID])
                },
                enumerable: true
            }
        } : {}),
        ...(typeof conn.setStatus !== 'function' ? {
            setStatus: {

                value(status) {
                    return conn.query({
                        tag: 'iq',
                        attrs: {
                            to: S_WHATSAPP_NET,
                            type: 'set',
                            xmlns: 'status',
                        },
                        content: [
                            {
                                tag: 'status',
                                attrs: {},
                                content: Buffer.from(status, 'utf-8')
                            }
                        ]
                    })
                },
                enumerable: true
            }
        } : {})
    })
    if (sock.user?.id) sock.user.jid = sock.decodeJid(sock.user.id)
    store.bind(sock)
    // Proteção central das marcações: o Baileys devolve números com o sufixo do aparelho ("5511...:0@s.whatsapp.net"),
    // e isso aparecia como "@5511...:0" no texto e deixava a marcação sem efeito. Limpamos antes de enviar.
    const rawSendMessage = sock.sendMessage.bind(sock)
    const limparJid = j => (typeof j === 'string' ? j.replace(/:\d+@/, '@') : j)
    const limparTexto = t => (typeof t === 'string' ? t.replace(/@(\d{6,16}):\d+(?!\d)/g, '@$1') : t)
    sock.sendMessage = (jid, content, ...rest) => {
        try {
            if (content && typeof content === 'object') {
                if ('text' in content) content.text = limparTexto(content.text)
                if ('caption' in content) content.caption = limparTexto(content.caption)
                if (Array.isArray(content.mentions)) content.mentions = [...new Set(content.mentions.map(limparJid))]
                const ci = content.contextInfo
                if (ci && Array.isArray(ci.mentionedJid)) ci.mentionedJid = [...new Set(ci.mentionedJid.map(limparJid))]
            }
        } catch (_) {}
        return rawSendMessage(jid, content, ...rest)
    }

    // Continua pedindo os lotes de mensagens pendentes até o fim (senão o bot fica "online" sem receber nada)
    applyOfflineCatchupFix(sock)
    return sock
}

export function smsg(conn, m, hasParent) {
    if (!m) return m

    let M = proto.WebMessageInfo
    m = M.fromObject(m)
    m.conn = conn
    let protocolMessageKey
    if (m.message) {
        if (m.mtype == 'protocolMessage' && m.msg.key) {
            protocolMessageKey = m.msg.key
            if (protocolMessageKey == 'status@broadcast') protocolMessageKey.remoteJid = m.chat
            if (!protocolMessageKey.participant || protocolMessageKey.participant == 'status_me') protocolMessageKey.participant = m.sender
            protocolMessageKey.fromMe = conn.decodeJid(protocolMessageKey.participant) === conn.decodeJid(conn.user.id)
            if (!protocolMessageKey.fromMe && protocolMessageKey.remoteJid === conn.decodeJid(conn.user.id)) protocolMessageKey.remoteJid = m.sender
        }
        if (m.quoted) if (!m.quoted.mediaMessage) delete m.quoted.download
    }
    if (!m.mediaMessage) delete m.download

    try {
        if (protocolMessageKey && m.mtype == 'protocolMessage') conn.ev.emit('message.delete', protocolMessageKey)
    } catch (e) {
        console.error(e)
    }
    return m
}

export function serialize() {
    const MediaType = ['imageMessage', 'videoMessage', 'audioMessage', 'stickerMessage', 'documentMessage', 'viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension']
    return Object.defineProperties(proto.WebMessageInfo.prototype, {
        conn: {
            value: undefined,
            enumerable: false,
            writable: true
        },
        id: {
            get() {
                return this.key?.id
            }
        },
        isBaileys: {
            get() {
                return this.id?.length === 16 || this.id?.startsWith('3EB0') && this.id?.length === 12 || false
            }
        },
        chat: {
            get() {
                const senderKeyDistributionMessage = this.message?.senderKeyDistributionMessage?.groupId
                return (
                    this.key?.remoteJid ||
                    (senderKeyDistributionMessage &&
                        senderKeyDistributionMessage !== 'status@broadcast'
                    ) || ''
                ).decodeJid()
            }
        },
        isGroup: {
            get() {
                return this.chat.endsWith('@g.us')
            },
            enumerable: true
        },

        sender: {
    get() {
        let jid = this.key?.fromMe
            ? this.conn?.user?.id
            : this.participant || this.key?.participant || this.chat || ''

        if (!jid) return jid
        return jid.split(':')[0]
    },
    enumerable: true
},

        fromMe: {
            get() {
                return this.key?.fromMe || areJidsSameUser(this.conn?.user.id, this.sender) || false
            }
        },
        mtype: {
            get() {
                if (!this.message) return ''
                const Message = extractMessageContent(this.message) || this.message
                const type = Object.keys(Message)
                return (!['senderKeyDistributionMessage', 'messageContextInfo'].includes(type[0]) && type[0]) ||
                    (type.length >= 3 && type[1] !== 'messageContextInfo' && type[1]) ||
                    type[type.length - 1]
            },
            enumerable: true
        },
        msg: {
            get() {
                if (!this.message) return null
                const Message = extractMessageContent(this.message) || this.message
                return Message[this.mtype] || Message[Object.keys(Message)[0]] || null
            }
        },
        mediaMessage: {
            get() {
                if (!this.message) return null
                const Message = extractMessageContent(this.message) || this.message
                if (!Message) return null
                const mtype = Object.keys(Message)[0]
                return MediaType.includes(mtype) ? Message : null
            },
            enumerable: true
        },
        mediaType: {
            get() {
                let message
                if (!(message = this.mediaMessage)) return null
                return Object.keys(message)[0]
            },
            enumerable: true,
        },
        quoted: {
            get() {

                const self = this
                const msg = self.msg
                const contextInfo = msg?.contextInfo
                const quoted = contextInfo?.quotedMessage
                if (!msg || !contextInfo || !quoted) return null
                const type = Object.keys(quoted)[0]
                let q = quoted[type]
                if (q == null) return null
                const text = typeof q === 'string' ? q : q?.text
                return Object.defineProperties(JSON.parse(JSON.stringify(typeof q === 'string' ? { text: q } : q)), {
                    mtype: {
                        get() {
                            return type
                        },
                        enumerable: true
                    },
                    mediaMessage: {
                        get() {
                            let Message = ((q.url || q.directPath) ? { ...quoted } : extractMessageContent(quoted)) || null
                            if (!Message) return null
                            let mtype = Object.keys(Message)[0]
                            if (['viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension'].includes(mtype)) {
                                Message = extractMessageContent(Message[mtype]?.message || Message[mtype])
                                if (!Message) return null
                                mtype = Object.keys(Message)[0]
                            }
                            return MediaType.includes(mtype) ? Message : null
                        },
                        enumerable: true
                    },
                    mediaType: {
                        get() {
                            let message
                            if (!(message = this.mediaMessage)) return null
                            return Object.keys(message)[0]
                        },
                        enumerable: true,
                    },
                    id: {
                        get() {
                            return contextInfo.stanzaId
                        },
                        enumerable: true
                    },
                    chat: {
                        get() {
                            return contextInfo.remoteJid || self.chat
                        },
                        enumerable: true
                    },
                    isBaileys: {
                        get() {
                            return this.id?.length === 16 || this.id?.startsWith('3EB0') && this.id.length === 12 || false
                        },
                        enumerable: true
                    },
                    sender: {
                        get() {
                            return (contextInfo.participant || this.chat || '').decodeJid()
                        },
                        enumerable: true
                    },
                    fromMe: {
                        get() {
                            return areJidsSameUser(this.sender, self.conn?.user.jid)
                        },
                        enumerable: true,
                    },
                    text: {
                        get() {
                            return text || this.caption || this.contentText || this.selectedDisplayText || ''
                        },
                        enumerable: true
                    },
                    mentionedJid: {
                        get() {
                            return q.contextInfo?.mentionedJid || self.getQuotedObj()?.mentionedJid || []
                        },
                        enumerable: true
                    },
                    name: {
                        get() {
                            const sender = this.sender
                            return sender ? self.conn?.getName(sender) : null
                        },
                        enumerable: true

                    },
                    vM: {
                        get() {
                            return proto.WebMessageInfo.fromObject({
                                key: {
                                    fromMe: this.fromMe,
                                    remoteJid: this.chat,
                                    id: this.id
                                },
                                message: quoted,
                                ...(self.isGroup ? { participant: this.sender } : {})
                            })
                        }
                    },
                    fakeObj: {
                        get() {
                            return this.vM
                        }
                    },

                    download: {
                        value(saveToFile = false) {
                            const mtype = this.mediaType
                            if (!this.mediaMessage || !mtype || !this.mediaMessage[mtype]) return null
                            return self.conn?.downloadM(this.mediaMessage[mtype], mtype.replace(/message/i, ''), saveToFile)
                        },
                        enumerable: true,
                        configurable: true,
                    },

                    reply: {

                        value(text, chatId, options) {
                            return self.conn?.reply(chatId ? chatId : this.chat, text, this.vM, options)
                        },
                        enumerable: true,
                    },
                    copy: {

                        value() {
                            const M = proto.WebMessageInfo
                            return smsg(conn, M.fromObject(M.toObject(this.vM)))
                        },
                        enumerable: true,
                    },
                    forward: {

                        value(jid, force = false, options) {
                            return self.conn?.sendMessage(jid, {
                                forward: this.vM, force, ...options
                            }, { ...options })
                        },
                        enumerable: true,
                    },
                    copyNForward: {

                        value(jid, forceForward = false, options) {
                            return self.conn?.copyNForward(jid, this.vM, forceForward, options)
                        },
                        enumerable: true,

                    },
                    cMod: {

                        value(jid, text = '', sender = this.sender, options = {}) {
                            return self.conn?.cMod(jid, this.vM, text, sender, options)
                        },
                        enumerable: true,

                    },
                    delete: {

                        value() {
                            return self.conn?.sendMessage(this.chat, { delete: this.vM.key })
                        },
                        enumerable: true,

                    },

                      react: {
                        value(text) {
                            return self.conn?.sendMessage(this.chat, {
                                react: {
                                    text,
                                    key: this.vM.key
                                }
                            })
                        },
                        enumerable: true,
                    }
                    //
                })
            },
            enumerable: true
        },
        _text: {
            value: null,
            writable: true,
        },
        text: {
            get() {
                if (typeof this._text === 'string' && this._text.length > 0) return this._text
                const msg = this.msg
                const text = (typeof msg === 'string' ? msg : msg?.text) || msg?.caption || msg?.contentText || ''
                return (typeof text === 'string' ? text : (
                    text?.selectedDisplayText ||
                    text?.hydratedTemplate?.hydratedContentText ||
                    text
                )) || ''
            },
            set(str) {
                return this._text = str
            },
            enumerable: true
        },
        mentionedJid: {
            get() {
                return this.msg?.contextInfo?.mentionedJid?.length && this.msg.contextInfo.mentionedJid || []
            },
            enumerable: true
        },
       name: {
    get() {
        return this.pushName || this.sender?.split('@')[0] || 'Usuario'
    },
    enumerable: true
},

download: {
            value(saveToFile = false) {
                const mtype = this.mediaType
                if (!this.mediaMessage || !mtype || !this.mediaMessage[mtype]) return null
                return this.conn?.downloadM(this.mediaMessage[mtype], mtype.replace(/message/i, ''), saveToFile)
            },
            enumerable: true,
            configurable: true
        },

       reply: {
    async value(text, chatId, options = {}) {
        const jid = chatId || this.chat
        if (!jid) return

        const formattedText = typeof text === 'string' ? text : format(text)
        return await this.conn.sendMessage(jid, {
            text: formattedText,
            ...options
        }, {
            quoted: this
        })
    }
},
        copy: {
            value() {
                const M = proto.WebMessageInfo
                return smsg(this.conn, M.fromObject(M.toObject(this)))
            },
            enumerable: true
        },
        forward: {
            value(jid, force = false, options = {}) {
                return this.conn?.sendMessage(jid, {
                    forward: this, force, ...options
                }, { ...options })
            },
            enumerable: true
        },
        copyNForward: {
            value(jid, forceForward = false, options = {}) {
                return this.conn?.copyNForward(jid, this, forceForward, options)
            },
            enumerable: true
        },
        cMod: {
            value(jid, text = '', sender = this.sender, options = {}) {
                return this.conn?.cMod(jid, this, text, sender, options)
            },
            enumerable: true
        },
        getQuotedObj: {
            value() {
                if (!this.quoted.id) return null
                const q = proto.WebMessageInfo.fromObject(this.conn?.loadMessage(this.quoted.id) || this.quoted.vM)
                return smsg(this.conn, q)
            },
            enumerable: true
        },
        getQuotedMessage: {
            get() {
                return this.getQuotedObj
            }
        },
        delete: {
            value() {
                return this.conn?.sendMessage(this.chat, { delete: this.key })
            },
            enumerable: true
        },

          react: {
            value(text) {
                return this.conn?.sendMessage(this.chat, {
                    react: {
                        text,
                        key: this.key
                    }
                })
            },
            enumerable: true
        }
        //
    })
}

export function protoType() {
    Buffer.prototype.toArrayBuffer = function toArrayBufferV2() {
        const ab = new ArrayBuffer(this.length);
        const view = new Uint8Array(ab);
        for (let i = 0; i < this.length; ++i) {
            view[i] = this[i];
        }
        return ab;
    }

    Buffer.prototype.toArrayBufferV2 = function toArrayBuffer() {
        return this.buffer.slice(this.byteOffset, this.byteOffset + this.byteLength)
    }

    ArrayBuffer.prototype.toBuffer = function toBuffer() {
        return Buffer.from(new Uint8Array(this))
    }

    Uint8Array.prototype.getFileType = ArrayBuffer.prototype.getFileType = Buffer.prototype.getFileType = async function getFileType() {
        return await fileTypeFromBuffer(this)
    }

    String.prototype.isNumber = Number.prototype.isNumber = isNumber

    String.prototype.capitalize = function capitalize() {
        return this.charAt(0).toUpperCase() + this.slice(1, this.length)
    }

    String.prototype.capitalizeV2 = function capitalizeV2() {
        const str = this.split(' ')
        return str.map(v => v.capitalize()).join(' ')
    }
    String.prototype.decodeJid = function decodeJid() {
        if (/:\d+@/gi.test(this)) {
            const decode = jidDecode(this) || {}
            return (decode.user && decode.server && decode.user + '@' + decode.server || this).trim()
        } else return this.trim()
    }

    Number.prototype.toTimeString = function toTimeString() {

        const seconds = Math.floor((this / 1000) % 60)
        const minutes = Math.floor((this / (60 * 1000)) % 60)
        const hours = Math.floor((this / (60 * 60 * 1000)) % 24)
        const days = Math.floor((this / (24 * 60 * 60 * 1000)))
        return (
            (days ? `${days} day(s) ` : '') +
            (hours ? `${hours} hour(s) ` : '') +
            (minutes ? `${minutes} minute(s) ` : '') +
            (seconds ? `${seconds} second(s)` : '')
        ).trim()
    }
    Number.prototype.getRandom = String.prototype.getRandom = Array.prototype.getRandom = getRandom
}

function isNumber() {
    const int = parseInt(this)
    return typeof int === 'number' && !isNaN(int)
}

function getRandom() {
    if (Array.isArray(this) || this instanceof String) return this[Math.floor(Math.random() * this.length)]
    return Math.floor(Math.random() * this)
}

