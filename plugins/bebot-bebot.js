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

startSubBot({ parent, m, args, usedPrefix, command })

}

async function startSubBot({ parent, m, args = [], usedPrefix = '.', command = 'serbot', restoreFolder = null }) {

const restoring = !!restoreFolder
const say = content => (m ? parent.sendMessage(m.chat, content, { quoted: m }).catch(e => console.log('[sub-bot] erro avisando:', e.message)) : null)
let reconnects = 0
let reconnectTimer = null
let announced = false
let everOpened = false
let pairingTimer = null


// .serbot qr → conecta lendo QR code (em vez do código de pareamento)
const wantQr = !restoring && String(args[0] || '').toLowerCase() === 'qr'
const reuseId = restoring ? restoreFolder : (wantQr ? undefined : args[0])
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
phoneNumber = m ? await parent.getNum(m.sender) : null
} catch {
phoneNumber = null
}

const methodCode = !wantQr && !restoring && (!!phoneNumber || process.argv.includes("code"))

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
conn.isSubBot = true

if (methodCode && !conn.authState.creds.registered) {

if (!phoneNumber) {
  await parent.reply(m.chat, `❌ No pude obtener tu número para generar el código.\n\nUsa el código QR: *${usedPrefix + command} qr*`, m)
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
aborted = true
clearTimeout(pairingTimer)
try { conn.ev.removeAllListeners() } catch {}
try { conn.ws.close() } catch {}
try { fs.rmSync(`./bebots/${authFolderB}`, { recursive: true, force: true }) } catch {}
await say({ text: `❌ *No pude generar el código de conexión* (${err?.message || 'error desconocido'}).\n\nWhatsApp puede estar limitando las solicitudes de código para este número. Espera unos minutos y envía *${usedPrefix + command}* de nuevo, o usa *${usedPrefix + command} qr*.` })
}

}, 3000)

}

// Rede de segurança: se nem o WhatsApp avisar, encerra o pareamento que ninguém concluiu
if (!restoring && !conn.authState?.creds?.registered) {
  pairingTimer = setTimeout(async () => {
    if (aborted || everOpened || conn.authState?.creds?.registered) return
    aborted = true
    try { conn.ev.removeAllListeners() } catch {}
    try { conn.ws.close() } catch {}
    try { fs.rmSync(`./bebots/${authFolderB}`, { recursive: true, force: true }) } catch {}
    await say({ text: `⌛ *El ${wantQr ? 'código QR' : 'código de conexión'} expiró sin ser usado.*\n\nPara intentarlo de nuevo, envía *${usedPrefix + command}${wantQr ? ' qr' : ''}*.` })
  }, 150000)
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
      await say({ image: png, caption: `📷 *Código QR de conexión*\n\n1. Abre WhatsApp en *otro* celular\n2. Dispositivos vinculados → Vincular un dispositivo\n3. Escanea este QR\n\n⚠️ Expira en ~60 s. Si expira, solo pide otro con *${usedPrefix + command} qr*.` })
    } catch (e) { console.log('Erro enviando QR:', e.message) }
  } else {
    aborted = true
    try { conn.ev.removeAllListeners() } catch {}
    try { conn.ws.close() } catch {}
    try { fs.rmSync(`./bebots/${authFolderB}`, { recursive: true, force: true }) } catch {}
    await say({ text: `⌛ El código QR expiró.\n\nPara intentarlo de nuevo, envía *${usedPrefix + command} qr*.` })
    return
  }
}

const code =
lastDisconnect?.error?.output?.statusCode ||
lastDisconnect?.error?.output?.payload?.statusCode

if (connection === "close" && !aborted) {

  const idx = global.conns.indexOf(conn)
  if (idx >= 0) global.conns.splice(idx, 1)

  const emPareamento = !everOpened && !conn.authState?.creds?.registered   // ainda não chegou a conectar
  const encerrar = async (msg, apagar = true) => {
    aborted = true
    clearTimeout(pairingTimer)
    try { conn.ev.removeAllListeners() } catch {}
    if (apagar) try { fs.rmSync(`./bebots/${authFolderB}`, { recursive: true, force: true }) } catch {}
    if (msg) await say({ text: msg })
  }
  const de = `Para intentarlo de nuevo, envía *${usedPrefix + command}${wantQr ? ' qr' : ''}*.`

  // Nunca chegou a conectar: o código/QR não foi usado a tempo ou o pareamento foi cancelado
  if (code === DisconnectReason.loggedOut && emPareamento) {
    console.log(`[sub-bot ${authFolderB}] pareamento não concluído (código ${code})`)
    return encerrar(`⌛ *El ${wantQr ? 'código QR' : 'código de conexión'} expiró sin ser usado* (o la vinculación fue cancelada en el celular).\n\n${de}`)
  }

  // Já tinha conectado e a pessoa removeu o aparelho no WhatsApp: a sessão não vale mais
  if (code === DisconnectReason.loggedOut) {
    console.log(`[sub-bot ${authFolderB}] deslogado, sessão removida`)
    return encerrar(`⛔ *Este sub-bot fue desconectado de WhatsApp* (el dispositivo fue eliminado de "Dispositivos vinculados").\n\nPara conectar de nuevo, envía *${usedPrefix + command}*.`)
  }

  // Outra sessão assumiu a conexão (440): não insiste, senão as duas ficam se derrubando
  if (code === DisconnectReason.connectionReplaced) {
    console.log(`[sub-bot ${authFolderB}] conexão substituída por outra sessão; parei de reconectar`)
    return encerrar(`⚠️ *Otra sesión tomó la conexión de este sub-bot* (el mismo número fue conectado en otro lugar).\n\nSi fue sin querer, envía *${usedPrefix + command} ${authFolderB}* para reconectar.`, false)
  }

  // Número bloqueado pelo WhatsApp
  if (code === DisconnectReason.forbidden) {
    console.log(`[sub-bot ${authFolderB}] WhatsApp recusou (403)`)
    return encerrar(`🚫 *WhatsApp rechazó la conexión de este número* (acceso denegado).\n\nPuede estar restringido o baneado. Espera un poco o prueba con otro número.`, emPareamento)
  }

  // Sessão corrompida / incompatível: precisa refazer
  if (code === DisconnectReason.badSession || code === DisconnectReason.multideviceMismatch) {
    console.log(`[sub-bot ${authFolderB}] sessão inválida (código ${code})`)
    return encerrar(`⚠️ *La sesión de este sub-bot quedó inválida* (código ${code}).\n\nFue eliminada. Para conectar de nuevo, envía *${usedPrefix + command}*.`)
  }

  // Qualquer outra queda (rede, 408, 428, 515...): tenta de novo com espera crescente
  if (reconnects >= 10) {
    aborted = true
    console.log(`[sub-bot ${authFolderB}] desisti depois de ${reconnects} tentativas`)
    await say({ text: `⛔ *El sub-bot se cayó y no pude reconectar* (última causa: ${motivoQueda(code)}, ${reconnects} intentos).\n\nEnvía *${usedPrefix + command} ${authFolderB}* para intentarlo de nuevo.` })
    return
  }
  if (!reconnectTimer) {
    reconnects++
    const wait = Math.min(3000 * reconnects, 60000)
    console.log(`[sub-bot ${authFolderB}] caiu (código ${code || '?'}); reconectando em ${wait / 1000}s (tentativa ${reconnects})`)
    reconnectTimer = setTimeout(async () => {
      reconnectTimer = null
      if (aborted) return
      try { await reloadHandler(true) } catch (e) { console.error('[sub-bot] erro reconectando:', e.message) }
    }, wait)
  }
}

if (connection === "open") {

conn.isInit = true
everOpened = true
clearTimeout(pairingTimer)
reconnects = 0
if (!global.conns.includes(conn)) global.conns.push(conn)

const numeroClone = conn.user?.id?.split(":")[0] || ''
const jidClone = conn.user?.id ? parent.decodeJid(conn.user.id) : null

if (!announced) {
  announced = true

  if (restoring) {
    console.log(`[sub-bot ${authFolderB}] restaurado: wa.me/${numeroClone}`)
  } else {
    // 1) Avisa quem pediu (antes de qualquer outra coisa, para o aviso nunca ficar de fora)
    await say({
      text: reuseId
        ? `✅ *Sub-bot reconectado!*\n\n🤖 wa.me/${numeroClone}`
        : `✅ *¡Sub-bot conectado con éxito!*\n\n🤖 Número: wa.me/${numeroClone}\n\nEn unos segundos te envío el *ID* para reconectar después.`
    })

    // 2) Log para o canal do dono (só se estiver configurado)
    if (global.canal_logid) {
      try {
        const logMsg = `\n┌─⊷ 🤖 *SUB-BOT CONECTADO*\n▢ 🤖 Bot: wa.me/${numeroClone}\n▢ 🕒 Hora: ${new Date().toLocaleString("pt-MZ", { timeZone: "Africa/Maputo" })}\n└──────────────\n`
        await parent.reply(global.canal_logid, logMsg, m, global.fwc)
      } catch (e) { console.log('Erro enviando log do sub-bot:', e.message) }
    }

    // 3) ID de reconexão, enviado no próprio WhatsApp do sub-bot (conn.user.jid não existe: usa o id decodificado)
    if (!reuseId && jidClone) {
      try {
        await sleep(5000)
        await parent.sendMessage(jidClone, { text: "✅ ¡Sub-bot conectado con éxito!\n\nGuarda el ID de abajo: con él puedes reconectar después." })
        await parent.sendMessage(jidClone, { text: `${usedPrefix + command} ${authFolderB}` })
      } catch (e) { console.log('Erro enviando ID de reconexão:', e.message) }
    }
  }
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
conn.isSubBot = true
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


/**
 * Reabre os sub-bots já conectados (pastas ./bebots/* com sessão registrada). Chamado pelo main.js quando o bot principal conecta,
 * para que um restart do Senna não derrube os clones.
 */
export async function restoreSubBots(parent) {
    if (!fs.existsSync('./bebots')) return 0
    let n = 0
    for (const dir of fs.readdirSync('./bebots')) {
        try {
            const credsPath = `./bebots/${dir}/creds.json`
            if (!fs.existsSync(credsPath)) continue
            const creds = JSON.parse(fs.readFileSync(credsPath, 'utf-8'))
            if (!creds?.registered) continue
            await startSubBot({ parent, restoreFolder: dir })
            n++
            await sleep(4000) // um de cada vez, para não abrir tudo junto
        } catch (e) {
            console.log(`[sub-bot ${dir}] não consegui restaurar:`, e.message)
        }
    }
    return n
}

handler.help = ["jadibot", "botclone", "serbot", "serbot qr"]
handler.tags = ["bebot"]
handler.command = ["bebot", "serbot", "jadibot", "botclone", "clonebot"]

export default handler

// Motivo legível para um código de desconexão do WhatsApp
function motivoQueda(code) {
  const mapa = { 408: 'tiempo agotado / sin red', 428: 'conexión cerrada por WhatsApp', 440: 'otra sesión tomó la conexión', 500: 'sesión inválida', 503: 'WhatsApp no disponible', 515: 'reinicio necesario', 401: 'dispositivo eliminado', 403: 'acceso denegado', 411: 'sesión incompatible' }
  return mapa[code] ? `${mapa[code]} (${code})` : `código ${code || 'desconocido'}`
}

function sleep(ms) {
return new Promise(resolve => setTimeout(resolve, ms))
}
