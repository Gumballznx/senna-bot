const {
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  fetchLatestWaWebVersion,
  makeCacheableSignalKeyStore,
  jidNormalizedUser
} = await import('@whiskeysockets/baileys')
import { resolveWaVersion } from '../lib/waConnectionFixes.js'
import { versaoSegura } from '../lib/versaoMinimaWA.js'

import NodeCache from "node-cache"
import crypto from "crypto"
import QRCode from "qrcode"
import fs from "fs"
import pino from "pino"
import readline from "readline"
import { makeWASocket } from "../lib/simple.js"
import { cloneGateError } from "../lib/cloneGate.js"

if (!(global.conns instanceof Array)) global.conns = []

let handler = async (m, { conn: parent, args, usedPrefix, command, isOwner }) => {
    const botJid = parent.user?.jid || (parent.user?.id ? parent.decodeJid(parent.user.id) : '')
    const botSettings = (botJid && global.db.data.settings[botJid]) ? global.db.data.settings[botJid] : {}

    // Grátis para todos. Só exige: opção "botclone" ligada (o dono sempre pode) + 1 clone ativo por pessoa.
    let numeroPedido = null
    try { numeroPedido = await parent.getNum(m.sender) } catch {}
    const gateErr = cloneGateError({
        botclone: !!botSettings.botclone,
        isOwner,
        active: (global.conns || []).filter(c => c?.user),
        number: numeroPedido
    })
    if (gateErr) throw gateErr

    if (!((args[0] && args[0] == 'plz') || (await global.conn).user.jid == parent.user.jid)) {
        throw `📌 Este comando solo puede ser usado en el bot principal\n\n wa.me/${global.conn.user.jid.split`@`[0]}?text=${usedPrefix}botclone`
    }

async function startBot() {

// .serbot qr → conecta lendo QR code (em vez do código de pareamento)
const wantQr = String(args[0] || '').toLowerCase() === 'qr'
const reuseId = wantQr ? undefined : args[0]
let qrSent = 0
let aborted = false

let authFolderB
let nameR = `senna_${crypto.randomBytes(10).toString('base64').replace(/[^a-zA-Z]/g, '').toUpperCase().slice(0, 6)}`

if (reuseId && fs.existsSync(`./bebots/${reuseId}`)) {

  authFolderB = reuseId

  if (!fs.existsSync(`./bebots/${authFolderB}/creds.json`)) {
    fs.rmSync(`./bebots/${authFolderB}`, { recursive: true, force: true })
    authFolderB = nameR
    fs.mkdirSync(`./bebots/${authFolderB}`, { recursive: true })
  }

} else {

  authFolderB = nameR
  fs.mkdirSync(`./bebots/${authFolderB}`, { recursive: true })

}

const { state, saveCreds } = await useMultiFileAuthState(`./bebots/${authFolderB}`)

const msgRetryCounterCache = new NodeCache()
const userDevicesCache = new NodeCache({ stdTTL: 0, checkperiod: 0 })

// Sub-bots: versão ao vivo do WhatsApp Web, nunca abaixo da mínima (antes podia cair na versão recusada → 405)
const version = versaoSegura(await resolveWaVersion({ fetchLatestWaWebVersion, fetchLatestBaileysVersion }))

let phoneNumber
try {
phoneNumber = await parent.getNum(m.sender)
} catch {
phoneNumber = null
}

const methodCode = !wantQr && (!!phoneNumber || process.argv.includes("code"))

const rl = readline.createInterface({ input: process.stdin, output: process.stdout })

const connectionOptions = {
logger: pino({ level: "silent" }),
version,
auth: {
creds: state.creds,
keys: makeCacheableSignalKeyStore(
state.keys,
pino({ level: "fatal" })
)
},
markOnlineOnConnect: true,
generateHighQualityLinkPreview: true,
msgRetryCounterCache,
userDevicesCache,

getMessage: async (key) => {
try {
let jid = jidNormalizedUser(key.remoteJid)
let msg = await store?.loadMessage(jid, key.id)
return msg?.message || ""
} catch {
return ""
}
}
}

let conn = makeWASocket(connectionOptions)

if (methodCode && !conn.authState.creds.registered) {

if (!phoneNumber) {
  await parent.reply(m.chat, `❌ Não consegui pegar o seu número para gerar o código.\n\nUse o QR code: *${usedPrefix + command} qr*`, m)
  return
}

let cleanedNumber = phoneNumber.replace(/[^0-9]/g, "")

setTimeout(async () => {

try {

let codeBot = await conn.requestPairingCode(cleanedNumber)

codeBot = codeBot?.match(/.{1,4}/g)?.join("-") || codeBot

await parent.sendFile(
m.chat,
"https://i.ibb.co/SKKdvRb/code.jpg",
"code.jpg",
`➤ *Código de Vinculación*

*${codeBot}*

1. Abre WhatsApp
2. Menú ⋮
3. Dispositivos vinculados
4. Vincular con número
5. Introduce el código

⚠️ El código solo funciona para este número.`,
m
)

} catch (err) {
console.log("Error generando pairing code:", err)
}

}, 3000)

}

conn.isInit = false
let isInit = true

async function connectionUpdate(update) {

const { connection, lastDisconnect, isNewLogin, qr } = update

if (aborted) return

// QR: manda UM só. Se expirar, avisa por texto e encerra (muitas tentativas podem fazer o WhatsApp banir o número).
if (qr && wantQr) {
  qrSent++
  if (qrSent === 1) {
    try {
      const png = await QRCode.toBuffer(qr, { scale: 8, margin: 2 })
      await parent.sendMessage(m.chat, { image: png, caption: `📷 *QR code de conexão*\n\n1. Abra o WhatsApp no *outro* celular\n2. Aparelhos conectados → Conectar um aparelho\n3. Escaneie este QR\n\n⚠️ Ele expira em ~60 s. Se expirar, é só pedir outro com *${usedPrefix + command} qr*.` }, { quoted: m })
    } catch (e) { console.log('Erro enviando QR:', e.message) }
  } else {
    aborted = true
    try { conn.ev.removeAllListeners() } catch {}
    try { conn.ws.close() } catch {}
    try { fs.rmSync(`./bebots/${authFolderB}`, { recursive: true, force: true }) } catch {}
    await parent.sendMessage(m.chat, { text: `⌛ O QR code expirou.\n\nPara tentar de novo, envie *${usedPrefix + command} qr*.` }, { quoted: m })
    return
  }
}

const code =
lastDisconnect?.error?.output?.statusCode ||
lastDisconnect?.error?.output?.payload?.statusCode

if (code && code !== DisconnectReason.loggedOut && conn?.ws.socket == null) {

let i = global.conns.indexOf(conn)
if (i < 0) return console.log(await reloadHandler(true).catch(console.error))

delete global.conns[i]
global.conns.splice(i, 1)

if (code === DisconnectReason.connectionClosed) {

parent.sendMessage(m.chat, {
text: "⛔ La conexión se cerró, tendrás que reconectarte Enviando o ID"
}, { quoted: m })

}

}

if (connection === "open") {

conn.isInit = true
global.conns.push(conn)

const numeroClone = conn.user?.id?.split(":")[0] || ''

// 1) Avisa quem pediu (antes de qualquer outra coisa, para o aviso nunca ficar de fora)
try {
  await parent.sendMessage(m.chat, {
    text: reuseId
      ? `✅ *Sub-bot reconectado!*\n\n🤖 wa.me/${numeroClone}`
      : `✅ *Sub-bot conectado com sucesso!*\n\n🤖 Número: wa.me/${numeroClone}\n\nEm alguns segundos eu te mando o *ID* para reconectar depois.`
  }, { quoted: m })
} catch (e) { console.log('Erro avisando conexão do sub-bot:', e.message) }

// 2) Log para o canal do dono (só se estiver configurado)
if (global.canal_logid) {
  try {
    const logMsg = `\n┌─⊷ 🤖 *SUB-BOT CONECTADO*\n▢ 🤖 Bot: wa.me/${numeroClone}\n▢ 🕒 Hora: ${new Date().toLocaleString("pt-MZ", { timeZone: "Africa/Maputo" })}\n└──────────────\n`
    await parent.reply(global.canal_logid, logMsg, m, global.fwc)
  } catch (e) { console.log('Erro enviando log do sub-bot:', e.message) }
}

// 3) ID de reconexão, enviado no próprio WhatsApp do sub-bot
if (!reuseId) {
  try {
    await new Promise(r => setTimeout(r, 5000))
    await parent.sendMessage(conn.user.jid, { text: "✅ Sub-bot conectado com sucesso!" })
    await parent.sendMessage(conn.user.jid, { text: `${usedPrefix + command} ${authFolderB}` })
  } catch (e) { console.log('Erro enviando ID de reconexão:', e.message) }
}

}

}

let handlerModule = await import("../handler.js")

async function reloadHandler(restatConn = false) {

try {
const Handler = await import(`../handler.js?update=${Date.now()}`)
if (Object.keys(Handler || {}).length) handlerModule = Handler
} catch (e) {
console.error(e)
}

if (restatConn) {
try { conn.ws.close() } catch {}
conn.ev.removeAllListeners()
conn = makeWASocket(connectionOptions)
isInit = true
}

if (!isInit) {

conn.ev.off("messages.upsert", conn.handler)
conn.ev.off("group-participants.update", conn.participantsUpdate)
conn.ev.off("groups.update", conn.groupsUpdate)
conn.ev.off("message.delete", conn.onDelete)
conn.ev.off("connection.update", conn.connectionUpdate)
conn.ev.off("creds.update", conn.credsUpdate)

}

conn.welcome = global.conn?.welcome || ""
conn.bye = global.conn?.bye || ""
conn.spromote = global.conn?.spromote || ""
conn.sdemote = global.conn?.sdemote || ""

conn.handler = handlerModule.handler.bind(conn)
conn.participantsUpdate = handlerModule.participantsUpdate.bind(conn)
conn.groupsUpdate = handlerModule.groupsUpdate.bind(conn)
conn.connectionUpdate = connectionUpdate.bind(conn)
conn.credsUpdate = saveCreds.bind(conn)

conn.ev.on("messages.upsert", conn.handler)
conn.ev.on("group-participants.update", conn.participantsUpdate)
conn.ev.on("groups.update", conn.groupsUpdate)
conn.ev.on("connection.update", conn.connectionUpdate)
conn.ev.on("creds.update", conn.credsUpdate)

isInit = false
return true

}

await reloadHandler(false)

}

startBot()

}

handler.help = ["jadibot", "botclone", "serbot", "serbot qr"]
handler.tags = ["bebot"]
handler.command = ["bebot", "serbot", "jadibot", "botclone", "clonebot"]

export default handler

function sleep(ms) {
return new Promise(resolve => setTimeout(resolve, ms))
}
