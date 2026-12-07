import { smsg } from './lib/simple.js'
import { format } from 'util'
import { fileURLToPath } from 'url'
import path, { join } from 'path'
import { unwatchFile, watchFile } from 'fs'
import chalk from 'chalk'
import { resolveUserJidAliases } from './lib/banHelper.js'

const { proto } = (await import('@whiskeysockets/baileys')).default
const isNumber = x => typeof x === 'number' && !isNaN(x)
import { subBotShouldStayQuiet } from './lib/subbotMute.js'
import { nsfwBlockedText } from './lib/nsfwNotice.js'
import { antipvBlocks } from './lib/cloneGate.js'

const delay = ms => isNumber(ms) && new Promise(resolve => setTimeout(function () {
    clearTimeout(this)
    resolve()
}, ms))

async function isUserBannedInDb(conn, rawJid, resolvedJid = null) {
    const users = global.db?.data?.users
    if (!users) return false
    const aliases = await resolveUserJidAliases(conn, rawJid, null)
    if (resolvedJid) aliases.add(resolvedJid)
    for (const j of aliases) {
        if (users[j]?.banned === true) return true
    }
    return false
}

export async function handler(chatUpdate) {

     let settings = {}

    this.msgqueque = this.msgqueque || []

    if (!chatUpdate)
        return

    let m = chatUpdate.messages[chatUpdate.messages.length - 1]
    if (!m)
        return

    // Ignora a mesma mensagem entregue de novo pelo WhatsApp (acontece quando o bot fica ocupado
    // com um download grande): sem isso o autodl baixava e enviava o mesmo arquivo duas vezes.
    // A chave inclui a conexão, então cada sub-bot continua tratando as suas mensagens.
    if (m.key?.id && m.key?.remoteJid) {
        global.processedMsgIds ||= new Map()
        const dedupKey = `${this.user?.id || ''}|${m.key.remoteJid}|${m.key.id}`
        const now = Date.now()
        if (global.processedMsgIds.has(dedupKey)) return
        global.processedMsgIds.set(dedupKey, now)
        if (global.processedMsgIds.size > 5000) {
            for (const [k, t] of global.processedMsgIds) {
                if (now - t > 30 * 60 * 1000 || global.processedMsgIds.size > 4000) global.processedMsgIds.delete(k)
                else break
            }
        }
    }
    if (global.db.data == null)
        await global.loadDatabase()

global.db.data ||= {}
global.db.data.users ||= {}
global.db.data.chats ||= {}
global.db.data.stats ||= {}
global.db.data.settings ||= {}
global.db.data.statsMsg ||= {}
global.db.data.licenses ||= {}

    try {
        m = smsg(this, m) || m
        if (!m)
            return
        m.exp = 0
        m.coin = 0
        m.diamond = false

        try {

    const userDefaults = {
        exp: 0,
        coin: 0,
        diamond: 500,
        bank: 0,
        registered: false,
        name: m.name,
        age: -1,
        regTime: -1,
        afk: -1,
        afkReason: '',
        banned: false,
        prem: false,
        premiumTime: 0,

        level: 0,
        role: 'Novato',
        autolevelup: false,
    }

    if (!global.db.data.users[m.sender])
        global.db.data.users[m.sender] = {}

    let user = global.db.data.users[m.sender]

    for (let key in userDefaults) {
        if (!(key in user) || user[key] === undefined || user[key] === null) {
            user[key] = userDefaults[key]
        }
    }

    const chatDefaults = {
        isBanned: false,
        welcome: false,
        detect: false,
        sWelcome: '',
        sBye: '',
        sPromote: '',
        sDemote: '',
        antiLink: false,
        nsfw: false,
        delete: true,
        rules: '',
        antiBotClone: false,
        autodl: false,
        expired: 0
    }

    if (!global.db.data.chats[m.chat])
        global.db.data.chats[m.chat] = {}

    let chat = global.db.data.chats[m.chat]

    for (let key in chatDefaults) {
        if (!(key in chat) || chat[key] === undefined || chat[key] === null) {
            chat[key] = chatDefaults[key]
        }
    }

    if (!global.db.data.settings)
        global.db.data.settings = {}

    const botJid = this.user?.jid || (this.user?.id ? this.decodeJid(this.user.id) : null)
    if (botJid) {

        if (!this.user.jid) this.user.jid = botJid

        const settingDefaults = {
            self: false,
            autoread: false,
            restrict: false,
            status: 0,
            solopv: false,
            sologp: true,
            restrictgp: false,
            botclone: false
        }

        if (!global.db.data.settings[botJid])
            global.db.data.settings[botJid] = {}

        settings = global.db.data.settings[botJid]

        for (let key in settingDefaults) {
            if (!(key in settings)) {
                settings[key] = settingDefaults[key]
            }
        }
    }

} catch (e) {
    console.error('Error initializing data:', e)
}

const opts = global.opts || {}
const isGroup = m.chat?.endsWith('g.us')
const text = typeof m.text === 'string' ? m.text : ''

m.text = text

if (opts.nyimak) return

if (settings.solopv && isGroup) return

if (opts.swonly && m.chat !== 'status@broadcast') return

if (!global.db.data.users[m.sender]) {
    global.db.data.users[m.sender] = {
        exp: 0,
        diamond: 500,
        level: 0,
        prem: false
    }
}

let _user = global.db.data && global.db.data.users && global.db.data.users[m.sender]
if (_user?.prem && _user?.premiumTime > 0 && Date.now() >= _user.premiumTime) {
    _user.prem = false
    _user.premiumTime = 0
}

const botNumber = this.user?.id?.replace(/:[0-9]+/g, '') || ''
const rawSender = (await conn.getJid(m.sender, m.chat)) || m.sender || ''
const sender = rawSender.endsWith('@s.whatsapp.net') ? rawSender : rawSender.split(':')[0].replace(/@.*$/, '') + '@s.whatsapp.net'
const normalize = v => v.replace(/[^0-9]/g, '') + '@s.whatsapp.net'

const isROwner = sender === botNumber || global.owner.some(v => {
    let raw = Array.isArray(v) ? v[0] : v
    return sender === normalize(raw) || (m.sender && m.sender.includes(raw)) || (sender && sender.includes(raw))
})
const isOwner = isROwner || m.fromMe
const isMods = isOwner || global.mods.map(v => normalize(v)).includes(sender)
const isPrems = isROwner || global.prems.map(v => normalize(v)).includes(sender) || (_user?.prem === true)

        // sub-bot calado onde o bot principal está online e no grupo (evita respostas duplicadas)
        if (await subBotShouldStayQuiet(this, m.chat, isGroup)) return

        // modo privado (self): vale SÓ para este bot (cada bot/sub-bot tem o seu); antes um sub-bot calava o principal
        if (settings.self && !isOwner && !isROwner) return

        // antipv: ignora o privado de quem não é dono — exceto os comandos de clone, enquanto o botclone estiver ligado
        if (antipvBlocks({ sologp: settings.sologp, isGroup, isOwner, botclone: settings.botclone, text: m.text, prefix: global.prefix })) return

        const isSenderBanned = await isUserBannedInDb(this, m.sender, sender)
        const isChatBanned = Boolean(global.db.data.chats?.[m.chat]?.isBanned)

        if (isGroup && m.text && m.text.trim().toUpperCase().startsWith('SENNA-')) {
            let code = m.text.trim().toUpperCase()
            global.db.data.licenses = global.db.data.licenses || {}
            if (global.db.data.licenses[code]) {
                let license = global.db.data.licenses[code]
                let created = typeof license === 'object' ? license.created : Date.now()
                let duration = typeof license === 'object' ? license.duration : license

                if (Date.now() - created > 24 * 60 * 60 * 1000) {
                    delete global.db.data.licenses[code]
                    await this.reply(m.chat, `🔴 *¡Licencia expirada!* Esta licencia fue generada hace más de 24 horas y no se usó a tiempo.`, m)
                    return
                }

                let chat = global.db.data.chats[m.chat]

                if (duration === -1) {
                    chat.expired = -1
                } else {
                    let currentExpired = chat.expired && chat.expired > Date.now() ? chat.expired : Date.now()
                    if (chat.expired === -1) {

                    } else {
                        chat.expired = currentExpired + duration
                    }
                }

                delete global.db.data.licenses[code]

                const formatDuration = (ms) => {
                    if (ms === -1) return 'Permanente'
                    let seconds = Math.floor((ms / 1000) % 60)
                    let minutes = Math.floor((ms / (1000 * 60)) % 60)
                    let hours = Math.floor((ms / (1000 * 60 * 60)) % 24)
                    let days = Math.floor((ms / (1000 * 60 * 60 * 24)) % 365)
                    let years = Math.floor(ms / (1000 * 60 * 60 * 24 * 365))

                    let parts = []
                    if (years > 0) parts.push(`${years}a`)
                    if (days > 0) parts.push(`${days}d`)
                    if (hours > 0) parts.push(`${hours}h`)
                    if (minutes > 0) parts.push(`${minutes}m`)
                    if (seconds > 0) parts.push(`${seconds}s`)
                    return parts.join(' ') || '0s'
                }

                let dateStr = chat.expired === -1 ? 'Nunca expira (Permanente)' : new Date(chat.expired).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })
                let durationStr = duration === -1 ? 'Permanente' : formatDuration(duration)

                await this.reply(m.chat, `✅ *¡LICENCIA CANJEADA CON ÉXITO!*\n\n🔑 *Código:* ${code}\n⏳ *Duración añadida:* ${durationStr}\n📅 *Nuevo vencimiento:* ${dateStr} (Brasilia)\n\n¡Gracias por apoyar! El bot ahora está activado en este grupo.`, m)
                return
            } else {
                await this.reply(m.chat, `❌ *¡Licencia inválida o ya utilizada!* Verifica que la escribiste correctamente.`, m)
                return
            }
        }

        if (opts['queque'] && m.text && !(isMods || isPrems)) {
            const previousID = this.msgqueque[this.msgqueque.length - 1]
            this.msgqueque.push(m.id || m.key.id)
            while (this.msgqueque.includes(previousID)) {
                await delay(5000)
            }
        }

        if (m.isBaileys)
            return
        m.exp += Math.ceil(Math.random() * 10)

        let usedPrefix

        const groupMetadata = m.isGroup ? await conn.getGroupMetadata(m.chat) : null
        const participants = groupMetadata?.participants || []
const user = (m.isGroup ? participants.find(u => this.decodeJid(u.id || u.jid) === this.decodeJid(m.sender)) : {}) || {}
const bot = (m.isGroup ? participants.find(u => { let id = this.decodeJid(u.id || u.jid); return id === this.decodeJid(this.user.jid) || id === this.decodeJid(this.user.lid) }) : {}) || {}

const isRAdmin = user?.admin === 'superadmin' || this.decodeJid(groupMetadata?.owner) === this.decodeJid(m.sender)
const isAdmin = !!user?.admin || this.decodeJid(groupMetadata?.owner) === this.decodeJid(m.sender)
const isBotAdmin = !!bot?.admin

        const ___dirname = path.join(path.dirname(fileURLToPath(import.meta.url)), './plugins')

        for (let name in global.plugins) {
            let plugin = global.plugins[name]
            if (!plugin)
                continue
            if (plugin.disabled)
                continue
            const __filename = join(___dirname, name)

            if (isChatBanned && name !== 'owner-unbanchat.js')
                continue

            const isModerationHook = name === '_antilink.js' || name === '_antiBotClone.js'
            const isBannedBlocked = isSenderBanned && !(isROwner && name === 'owner-unbanUser.js')
            if (isBannedBlocked && !isModerationHook)
                continue

            if (typeof plugin.all === 'function') {
                if (isGroup && !isOwner) {
                    const botJid = this.user?.jid || (this.user?.id ? this.decodeJid(this.user.id) : '')
                    let chat = global.db.data.chats[m.chat]
                    let botSettings = global.db.data.settings?.[botJid] || {}
                    if (botSettings.restrictgp) {
                        const hasLicense = chat?.expired === -1 || (chat?.expired && chat.expired > Date.now())
                        if (!hasLicense && name !== '_templateResponse.js' && name !== '_cmdWithMedia.js') {
                            continue
                        }
                    }
                }
                try {
                    await plugin.all.call(this, m, {
                        chatUpdate,
                        __dirname: ___dirname,
                        __filename
                    })
                } catch (e) {

                    console.error(e)
                }
            }
            if (!opts['restrict'])
                if (plugin.tags && plugin.tags.includes('admin')) {

                    continue
                }

            const str2Regex = str => str.replace(/[|\\{}()[\]^$+*?.]/g, '\\$&')
            let _prefix = plugin.customPrefix ? plugin.customPrefix : conn.prefix ? conn.prefix : global.prefix

            let match = (_prefix instanceof RegExp ?
                [[_prefix.exec(m.text), _prefix]] :
                Array.isArray(_prefix) ?
                    _prefix.map(p => {
                        let re = p instanceof RegExp ?
                            p :
                            new RegExp(str2Regex(p))
                        return [re.exec(m.text), re]
                    }) :
                    typeof _prefix === 'string' ?
                        [[new RegExp(str2Regex(_prefix)).exec(m.text), new RegExp(str2Regex(_prefix))]] :
                        [[[], new RegExp]]
            ).find(p => p[1])

            if (typeof plugin.before === 'function') {
                if (await plugin.before.call(this, m, {
                    match,
                    conn: this,
                    participants,
                    groupMetadata,
                    user,
                    bot,
                    isROwner,
                    isOwner,
                    isRAdmin,
                    isAdmin,
                    isBotAdmin,
                    isPrems,
                    chatUpdate,
                    __dirname: ___dirname,
                    __filename
                }))
                    continue
            }

            if (isBannedBlocked)
                continue

            if (typeof plugin !== 'function')
                continue

            if ((usedPrefix = (match[0] || '')[0])) {
                m.prefix = usedPrefix
                let noPrefix = m.text.replace(usedPrefix, '')
                let [command, ...args] = noPrefix.trim().split` `.filter(v => v)
                args = args || []
                let _args = noPrefix.trim().split` `.slice(1)
                let text = _args.join` `
                command = (command || '').toLowerCase()
                let fail = plugin.fail || global.dfail
                let isAccept = plugin.command instanceof RegExp ?
                    plugin.command.test(command) :
                    Array.isArray(plugin.command) ?
                        plugin.command.some(cmd => cmd instanceof RegExp ?
                            cmd.test(command) :
                            cmd === command
                        ) :
                        typeof plugin.command === 'string' ?
                            plugin.command === command :
                            false

                if (!isAccept)
                    continue
                m.plugin = name

                if (isGroup && !isOwner && name !== 'owner-aluguel.js') {
                    const botJid = this.user?.jid || (this.user?.id ? this.decodeJid(this.user.id) : '')
                    let chat = global.db.data.chats[m.chat]
                    let botSettings = global.db.data.settings[botJid] || {}
                    if (botSettings.restrictgp) {
                        if (chat.expired !== -1 && (!chat.expired || chat.expired === 0 || Date.now() > chat.expired)) {
                            if (Date.now() - (chat.lastAluguelWarn || 0) > 15000) {
                                chat.lastAluguelWarn = Date.now()
                                let ownerNumber = Array.isArray(global.owner[0]) ? global.owner[0][0] : global.owner[0]
                                await this.reply(m.chat, `⚠️ *MODO ALQUILER ACTIVO*\n\nEste grupo no está autorizado a usar los comandos del bot o el período de alquiler expiró.\n\nPara alquilar el bot para tu grupo o activar una licencia, contacta al propietario: *wa.me/${ownerNumber}*`, m)
                            }
                            return
                        }
                    }
                }

                if (m.chat in global.db.data.chats || m.sender in global.db.data.users) {
                    let chat = global.db.data.chats[m.chat]
                    if (name != 'owner-unbanchat.js' && chat?.isBanned)
                        return
                    if (name != 'owner-unbanUser.js' && isSenderBanned)
                        return
                }
                if (plugin.rowner && plugin.owner && !(isROwner || isOwner)) {
                    fail('owner', m, this)
                    continue
                }
                if (plugin.rowner && !isROwner) {
                    fail('rowner', m, this, usedPrefix)
                    continue
                }
                if (plugin.owner && !isOwner) {
                    fail('owner', m, this, usedPrefix)
                    continue
                }
                if (plugin.mods && !isMods) {
                    fail('mods', m, this, usedPrefix)
                    continue
                }
                if (plugin.premium && !isPrems) {
                    fail('premium', m, this, usedPrefix)
                    continue
                }
                if (plugin.group && !m.isGroup) {
                    fail('group', m, this, usedPrefix)
                    continue
                } else if (plugin.botAdmin && !isBotAdmin) {
                    fail('botAdmin', m, this, usedPrefix)
                    continue
                } else if (plugin.admin && !isAdmin) {
                    fail('admin', m, this, usedPrefix)
                    continue
                }
                if (plugin.private && m.isGroup) {
                    fail('private', m, this, usedPrefix)
                    continue
                }
                let chat = global.db.data.chats[m.chat] || {}
                let isNsfw = plugin.nsfw || (Array.isArray(plugin.tags) && plugin.tags.some(t => ['nsfw', 'ansfw'].includes(t)))
                if (isNsfw) {
                    if (m.isGroup && !chat?.nsfw) {
                        this.reply(m.chat, nsfwBlockedText(usedPrefix, 'Este comando está clasificado como +18 y'), m)
                        continue
                    }
                    if (!_user.registered) {
                        this.reply(m.chat, `🔞 ¡Los comandos +18 requieren registro de mayoría de edad!\n\nRegístrate usando:\n*${usedPrefix}reg Nombre+Edad+Género*\n(Ejemplo: *${usedPrefix}reg Carlos+20+M*)`, m)
                        continue
                    }
                    if ((_user.age || 0) < 18) {
                        this.reply(m.chat, `🔞 Acceso denegado: ¡Eres menor de 18 años!`, m)
                        continue
                    }
                }
                if (plugin.register == true && _user.registered == false) {
                    fail('unreg', m, this, usedPrefix)
                    continue
                }
                m.isCommand = true
                let xp = 'exp' in plugin ? parseInt(plugin.exp) : 17
                if (xp > 200)
                    m.reply('chirrido -_-')
                else
                    m.exp += xp
                if (!isPrems && plugin.diamond && global.db.data.users[m.sender].diamond < plugin.diamond * 1) {
                    this.reply(m.chat, `✳️ Tus diamantes se agotaron\nuse el siguiente comando para comprar más diamantes\n\n*${usedPrefix}buy*`, m)
                    continue
                }
                if (plugin.level > _user.level) {
                    this.reply(m.chat, `✳️ nivel requerido ${plugin.level} para usar este comando. \nTu nivel ${_user.level}`, m)
                    continue
                }
                let extra = {
                    match,
                    usedPrefix,
                    noPrefix,
                    _args,
                    args,
                    command,
                    text,
                    conn: this,
                    participants,
                    groupMetadata,
                    user,
                    bot,
                    isROwner,
                    isOwner,
                    isRAdmin,
                    isAdmin,
                    isBotAdmin,
                    isPrems,
                    chatUpdate,
                    __dirname: ___dirname,
                    __filename
                }
                try {
                    await plugin.call(this, m, extra)

                    if (!isPrems && !m.error)
                        m.diamond = m.diamond || plugin.diamond || false
                } catch (e) {

                    m.error = e
                    m.diamond = false
                    console.error(e)
                    if (e) {
                        let text = format(e)
                        for (let key of Object.values(global.APIKeys))
                            text = text.replace(new RegExp(key, 'g'), '#HIDDEN#')
                        m.reply(text)

                    }
                } finally {

                    if (typeof plugin.after === 'function') {
                        try {
                            await plugin.after.call(this, m, extra)
                        } catch (e) {
                            console.error(e)
                        }
                    }
                    if (m.diamond)
                        m.reply(`Usaste *${+m.diamond}* 💎`)
                }
                break
            }

        }

        if (!m.plugin && !m.isCommand && !isSenderBanned && !isChatBanned && m.text && global.prefix && global.prefix.test(m.text)) {
            const prefixMatch = m.text.match(global.prefix)
            const usedP = prefixMatch ? prefixMatch[0] : '.'
            const rawAfter = m.text.slice(usedP.length).trim()
            const candidateCmd = rawAfter.split(/\s+/)[0]?.toLowerCase()
            if (candidateCmd && candidateCmd.length >= 2 && /^[a-zA-Z0-9_]+$/.test(candidateCmd)) {
                let chat = global.db.data.chats[m.chat]
                if (!chat?.isBanned) {
                    m.react('❓')
                    await this.reply(m.chat, `❎ El comando *${usedP}${candidateCmd}* no existe.\n\n💡 Escribe *${usedP}menu* para ver la lista de comandos.`, m)
                }
            }
        }
    } catch (e) {
        console.error(e)
    } finally {
        if (opts['queque'] && m.text) {
            const quequeIndex = this.msgqueque.indexOf(m.id || m.key.id)
            if (quequeIndex !== -1)
                this.msgqueque.splice(quequeIndex, 1)
        }

        let user, stats = global.db.data.stats
        if (m) {
            if (m.sender && (user = global.db.data.users[m.sender])) {
                user.exp += m.exp
                user.diamond -= m.diamond * 1
            }

if (m.isGroup && m.sender) {
    let statsMsg = global.db.data.statsMsg || {}

    let chatId = m.chat
    let userId = m.sender

    if (!statsMsg[chatId]) statsMsg[chatId] = {}
    if (!statsMsg[chatId][userId]) statsMsg[chatId][userId] = 0

    statsMsg[chatId][userId] += 1

    global.db.data.statsMsg = statsMsg
}

            let stat
            if (m.plugin) {
                let now = +new Date
                if (m.plugin in stats) {
                    stat = stats[m.plugin]
                    if (!isNumber(stat.total))
                        stat.total = 1
                    if (!isNumber(stat.success))
                        stat.success = m.error != null ? 0 : 1
                    if (!isNumber(stat.last))
                        stat.last = now
                    if (!isNumber(stat.lastSuccess))
                        stat.lastSuccess = m.error != null ? 0 : now
                } else
                    stat = stats[m.plugin] = {
                        total: 1,
                        success: m.error != null ? 0 : 1,
                        last: now,
                        lastSuccess: m.error != null ? 0 : now
                    }
                stat.total += 1
                stat.last = now
                if (m.error == null) {
                    stat.success += 1
                    stat.lastSuccess = now
                }
            }
        }

        try {
            if (!opts['noprint']) {
                if (!global._printModule) global._printModule = (await import('./lib/print.js')).default
                await global._printModule(m, this)
            }
        } catch (e) {
            console.log(m, m.quoted, e)
        }
        if (opts['autoread'])
            await this.chatRead(m.chat, m.isGroup ? m.sender : undefined, m.id || m.key.id).catch(() => { })
    }
}

/** Modo privado (self) DESTE bot. É por bot: o do principal não afeta os sub-bots e vice-versa. */
function isSelfMode(sock) {
    const jid = sock?.user?.jid || (sock?.user?.id ? sock.decodeJid(sock.user.id) : '')
    return !!(jid && global.db?.data?.settings?.[jid]?.self)
}

export async function participantsUpdate({ id, participants, action }) {
    if (isSelfMode(this)) return
    // boas-vindas/adeus: se o bot principal já está no grupo e online, o sub-bot não responde (senão duplica)
    if (await subBotShouldStayQuiet(this, id, String(id || '').endsWith('@g.us'))) return
    if (global.db.data == null) await loadDatabase()

    let chat = global.db.data.chats[id] || {}
    let text = ''

    const normalize = (p) =>
        typeof p === 'string' ? p : p?.id

    // Nada aqui pode travar o envio: cada consulta ao WhatsApp/internet tem tempo máximo.
    // (Antes esperava até 120 s por consulta + uma API de imagem fora do ar → 2 a 10 min de atraso.)
    const withTimeout = (p, ms, fallback) => Promise.race([
        Promise.resolve(p).catch(() => fallback),
        new Promise(r => setTimeout(() => r(fallback), ms))
    ])

    // Atualiza a lista de membros no cache na hora (o Baileys usa essa lista para criptografar
    // as mensagens do grupo; quem acabou de entrar precisa estar nela para ler as boas-vindas)
    try {
        const cached = global.groupMetaCache?.get(id)
        if (cached && Array.isArray(cached.participants)) {
            const ids = participants.map(normalize).filter(Boolean)
            if (action === 'add') {
                for (const pid of ids) if (!cached.participants.some(x => x.id === pid)) cached.participants.push({ id: pid, admin: null })
            } else if (action === 'remove') {
                cached.participants = cached.participants.filter(x => !ids.includes(x.id))
            } else if (action === 'promote' || action === 'demote') {
                for (const x of cached.participants) if (ids.includes(x.id)) x.admin = action === 'promote' ? 'admin' : null
            }
            global.groupMetaCache.set(id, cached)
            this._groupMetadataCache?.set?.(id, { data: cached, ts: Date.now() })
        } else {
            this._groupMetadataCache?.delete?.(id)
        }
    } catch (_) {}

    try {
    switch (action) {

        case 'add':
        case 'remove':
            if (!chat.welcome) break

            let groupMetadata =
                global.groupMetaCache?.get(id) ||
                (conn.chats[id] || {}).metadata ||
                await withTimeout(this.getGroupMetadata ? this.getGroupMetadata(id) : this.groupMetadata(id), 8000, null) ||
                {}

            for (let participant of participants) {

                const user = normalize(participant)
                if (!user) continue

                text = (action === 'add'
                    ? (chat.sWelcome || this.welcome || conn.welcome || 'Bienvenido, @user')
                        .replace('@group', groupMetadata.subject || '')
                        .replace('@desc', groupMetadata.desc?.toString() || 'Desconocido')
                    : (chat.sBye || this.bye || conn.bye || 'Adiós, @user')
                ).replace('@user', '@' + user.split('@')[0])

                // Imagem: foto da pessoa → foto do grupo → imagem padrão do bot (cada uma com tempo máximo).
                // Quem sai do grupo ou esconde a foto na privacidade não tem foto disponível para o bot.
                let image = null
                const axios = (await import('axios')).default
                const baixar = async (url) => {
                    if (!url) return null
                    try {
                        const res = await axios.get(url, { responseType: 'arraybuffer', timeout: 8000 })
                        return res.data?.length > 500 ? Buffer.from(res.data) : null
                    } catch (_) { return null }
                }
                const [ppUser, ppGroup] = await Promise.all([
                    withTimeout(this.profilePictureUrl(user, 'image'), 5000, null),
                    withTimeout(this.profilePictureUrl(id, 'image'), 5000, null)
                ])
                image = await baixar(ppUser) || await baixar(ppGroup) || await baixar(global.fg_avatar)

                if (image) {
                    await this.sendMessage(id, { image, caption: text, mentions: [user] })
                } else {
                    await this.sendMessage(id, { text, mentions: [user] })
                }
            }
            break

        case 'promote':
        case 'demote':
            if (!chat.detect) break

            for (let participant of participants) {

                const user = normalize(participant)
                if (!user) continue

                let pp = await withTimeout(this.profilePictureUrl(user, 'image'), 5000, global.fg_avatar) || global.fg_avatar

                text = action === 'promote'
                    ? (chat.sPromote || this.spromote || conn.spromote || '@user ahora es administrador 🛡️')
                    : (chat.sDemote || this.sdemote || conn.sdemote || '@user ya no es administrador')

                text = text.replace('@user', '@' + user.split('@')[0])

                await this.sendFile(id, pp, 'pp.jpg', text, null, false, {
                    mentions: [user]
                })
            }
            break
    }
    } catch (e) {
        console.error('[participantsUpdate] erro:', e?.message || e)
    }
}

export async function groupsUpdate(groupsUpdate) {
    if (isSelfMode(this))
        return
    for (const groupUpdate of groupsUpdate) {
        if (groupUpdate?.id) { global.groupMetaCache?.del(groupUpdate.id); this._groupMetadataCache?.delete?.(groupUpdate.id) }
        const id = groupUpdate.id
        if (!id) continue
        if (await subBotShouldStayQuiet(this, id, true)) continue
        let chats = global.db.data.chats[id], text = ''
        if (!chats?.detect) continue
        if (groupUpdate.desc) text = (chats.sDesc || this.sDesc || conn.sDesc).replace('@desc', groupUpdate.desc)
        if (groupUpdate.subject) text = (chats.sSubject || this.sSubject || conn.sSubject).replace('@group', groupUpdate.subject)
        if (groupUpdate.icon) text = (chats.sIcon || this.sIcon || conn.sIcon).replace('@icon', groupUpdate.icon)
        if (groupUpdate.revoke) text = (chats.sRevoke || this.sRevoke || conn.sRevoke).replace('@revoke', groupUpdate.revoke)
        if (!text) continue
        await this.sendMessage(id, { text, mentions: this.parseMention(text) })
    }
}

export async function deleteUpdate(update) {
    try {
        const { key, update: msgUpdate } = update || {}

        if (!key || !msgUpdate) return
        const { remoteJid, id, participant, fromMe } = key

        if (fromMe) return

        const isDelete =
            msgUpdate?.message?.protocolMessage?.type === 0 ||
            msgUpdate?.messageStubType === 1

        if (!isDelete) return

        let raw = await this.loadMessage(remoteJid, id)
        if (!raw || !raw.message) return

        if (!raw.key) raw.key = {}
        if (raw.key.fromMe === undefined) raw.key.fromMe = false

        let msg = this.serializeM ? this.serializeM(raw) : raw
        const chatJid = msg.chat || remoteJid
        const isGroup = Boolean(chatJid?.endsWith('@g.us'))
        const botJid = this.user?.jid || (this.user?.id ? this.decodeJid(this.user.id) : '')
        const settings = (botJid && global.db?.data?.settings?.[botJid]) || {}

        const rawUser = participant || remoteJid
        const resolvedUser = (typeof this.getJid === 'function'
            ? await this.getJid(rawUser, isGroup ? chatJid : undefined).catch(() => null)
            : null) || rawUser
        const userClean = String(resolvedUser || '').split(':')[0].replace(/@.*$/, '')
        const botClean = String(this.user?.id || '').split(':')[0].replace(/@.*$/, '')
        const isDelOwner = Boolean(
            (botClean && userClean === botClean) ||
            (Array.isArray(global.owner) && global.owner.some(v => {
                const rawOwner = String(Array.isArray(v) ? v[0] : v).replace(/[^0-9]/g, '')
                return rawOwner && (userClean === rawOwner || String(rawUser || '').includes(rawOwner))
            }))
        )

        if (settings.self && !isDelOwner) return
        if (settings.sologp && !isGroup && !isDelOwner) return
        if (settings.solopv && isGroup) return

        let chat = global.db.data.chats?.[chatJid] || {}
        if (chat?.isBanned) return
        if (isGroup && settings.restrictgp && !isDelOwner) {
            const hasLicense = chat.expired === -1 || (chat.expired && chat.expired > Date.now())
            if (!hasLicense) return
        }
        // Antidelete fica desativado por padrão; só atua quando explicitamente ligado (chat.delete === false)
        if (chat.delete !== false) return

        let user = rawUser

        let pushName = msg.pushName || 'Desconocido'
        let type = Object.keys(msg.message || {})[0] || 'desconocido'
        let text =
            msg.text ||
            msg.message?.conversation ||
            msg.message?.extendedTextMessage?.text ||
            'Sin texto'

        let info = `
≡ *ANTI DELETE DETECTADO*

┌─⊷ 📌 *Usuario*
▢ *Nombre* : ${pushName}
▢ *Número* : @${user.split('@')[0]}
└─────────────
┌─⊷ 📂 *Mensaje*
▢ *Tipo* : ${type}
▢ *Contenido* : ${text}
└────────────

💡 Usa *${typeof global.prefix === 'string' ? global.prefix : '.'}off antidelete* para desactivar
`.trim()

        await this.reply(msg.chat, info, msg, {
            mentions: [user]
        })

        await this.copyNForward(msg.chat, raw).catch(e =>
            console.log('Forward error:', e)
        )

    } catch (e) {
        console.error('Error en deleteUpdate:', e)
    }
}

global.dfail = (type, m, conn, usedPrefix) => {
    let p = usedPrefix || m?.prefix || (typeof global.prefix === 'string' ? global.prefix : '.')
    let msg = {
        rowner: `👑 Este comando solo puede ser utilizado por el *Creador del bot*`,
        owner: `🔱 Este comando solo puede ser utilizado por el *Owner y Sub Bots*`,
        mods: `🔰 Esta función es solo para *Para moderadores del Bot*`,
        premium: `💠 Este comando es solo para miembros *Premium*\n\nEscribe *${p}premium* para más información`,
        group: `⚙️ Este comando solo se puede usar en grupos`,
        private: `📮 Este comando solo se puede usar en el chat *privado del Bot*`,
        admin: `🛡️ Este comando es solo para *Admins* del grupo`,
        botAdmin: `💥 ¡Para usar este comando debo ser *Administrador!*`,
        unreg: `📇 Regístrate para usar esta función escribiendo:\n\n*${p}reg*`,
        restrict: '🔐 Esta característica está *deshabilitada*'
    }[type]

    if (msg) return m.reply(msg)
}

let file = global.__filename(import.meta.url, true)
watchFile(file, async () => {
    unwatchFile(file)
    console.log(chalk.magenta("✅  Se actualizo 'handler.js'"))
    if (global.reloadHandler) console.log(await global.reloadHandler())
})
