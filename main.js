import './config.js';
import { versaoSegura } from './lib/versaoMinimaWA.js'
import { resolveWaVersion } from './lib/waConnectionFixes.js'
import { createRequire } from "module";
import path, { join } from 'path'
import { fileURLToPath, pathToFileURL } from 'url'
import { platform } from 'process'
import * as ws from 'ws';
import chalk from 'chalk'
import { readdirSync, unlinkSync, existsSync, readFileSync, watch } from 'fs'
import yargs from 'yargs';
import { spawn } from 'child_process';
import lodash from 'lodash';
import syntaxerror from 'syntax-error';
import { tmpdir } from 'os';

import { makeWASocket } from './lib/simple.js'
import { protoType, serialize } from './lib/simple.js'

import { Low, JSONFile } from 'lowdb';
import pino from 'pino';
import { mongoDB, mongoDBV2 } from './lib/mongoDB.js';
import store from './lib/store.js'
const {
    useMultiFileAuthState,
    DisconnectReason,
    fetchLatestBaileysVersion,
    fetchLatestWaWebVersion,
    makeCacheableSignalKeyStore,
    jidNormalizedUser,
    Browsers
   } = await import('@whiskeysockets/baileys')
import NodeCache from 'node-cache'
import fs from 'fs'
import qrcode from 'qrcode'
const { chain } = lodash

protoType()
serialize()

global.__filename = function filename(pathURL = import.meta.url, rmPrefix = platform !== 'win32') { return rmPrefix ? /file:\/\/\//.test(pathURL) ? fileURLToPath(pathURL) : pathURL : pathToFileURL(pathURL).toString() }; global.__dirname = function dirname(pathURL) { return path.dirname(global.__filename(pathURL, true)) }; global.__require = function require(dir = import.meta.url) { return createRequire(dir) }

global.API = (name, path = '/', query = {}, apikeyqueryname) => (name in global.APIs ? global.APIs[name] : name) + path + (query || apikeyqueryname ? '?' + new URLSearchParams(Object.entries({ ...query, ...(apikeyqueryname ? { [apikeyqueryname]: global.APIKeys[name in global.APIs ? global.APIs[name] : name] } : {}) })) : '')

global.timestamp = {
  start: new Date
}

const __dirname = global.__dirname(import.meta.url)

global.opts = new Object(yargs(process.argv.slice(2)).exitProcess(false).parse())
global.prefix = new RegExp('^[' + (opts['prefix'] || '.').replace(/[|\\{}()[\]^$+*?.\-\^]/g, '\\$&') + ']')

const _dbBase = process.env.SENNA_CWD || process.cwd()

global.db = new Low(
  /https?:\/\//.test(opts['db'] || '') ?
    new cloudDBAdapter(opts['db']) : /mongodb(\+srv)?:\/\//i.test(opts['db']) ?
      (opts['mongodbv2'] ? new mongoDBV2(opts['db']) : new mongoDB(opts['db'])) :
      new JSONFile(join(_dbBase, `${opts._[0] ? opts._[0] + '_' : ''}database.json`))
)

global.DATABASE = global.db
global.loadDatabase = async function loadDatabase() {
  if (global.db.READ) return new Promise((resolve) => {
    const intervalId = setInterval(async function () {
      if (!global.db.READ) {
        clearInterval(intervalId)
        resolve(global.db.data == null ? global.loadDatabase() : global.db.data)
      }
    }, 1 * 1000)
  })
  if (global.db.data !== null) return
  global.db.READ = true
  await global.db.read().catch(console.error)
  global.db.READ = null
  global.db.data = {
    users: {},
    chats: {},
    stats: {},
    msgs: {},
    sticker: {},
    settings: {},
    ...(global.db.data || {})
  }
  global.db.chain = chain(global.db.data)
}
loadDatabase()

global.authFile = path.join(process.env.SENNA_CWD || process.cwd(), 'sessions')
if (!fs.existsSync(global.authFile)) fs.mkdirSync(global.authFile, { recursive: true })
const {state, saveState, saveCreds} = await useMultiFileAuthState(global.authFile)
const msgRetryCounterCache = new NodeCache({ stdTTL: 1800, checkperiod: 300 })
const userDevicesCache = new NodeCache({ stdTTL: 1800, checkperiod: 300 })
// Cache de metadados de grupo: evita que o Baileys consulte o WhatsApp a cada envio (erro rate-overlimit)
global.groupMetaCache = global.groupMetaCache || new NodeCache({ stdTTL: 300, checkperiod: 120, useClones: false })
// Versão AO VIVO do WhatsApp Web (reserva: GitHub do Baileys), nunca abaixo da versão mínima
const versaoLista = await resolveWaVersion({ fetchLatestWaWebVersion, fetchLatestBaileysVersion })
const version = versaoSegura(versaoLista)

const connectionOptions = {
    logger: pino({ level: 'silent' }),
    version,
    browser: Browsers.ubuntu('Chrome'),
    auth: {
        creds: state.creds,
        keys: makeCacheableSignalKeyStore(
            state.keys,
            pino({ level: 'fatal' })
        ),
    },
    markOnlineOnConnect: true,
    generateHighQualityLinkPreview: false,
    syncFullHistory: false,
    defaultQueryTimeoutMs: 120000,
    connectTimeoutMs: 60000,
    msgRetryCounterCache,
    userDevicesCache,
    cachedGroupMetadata: async (jid) => global.groupMetaCache.get(jid),
    getMessage: async (key) => {
        let jid = jidNormalizedUser(key.remoteJid);
        let msg = await store.loadMessage(jid, key.id);
        return msg?.message || "";
    }
};

global.conn = makeWASocket(connectionOptions)

store.bind(conn)
conn.store = store

setInterval(() => {
    try {
        if (global.conn?.messages) {
            for (const jid in global.conn.messages) {
                const msgs = global.conn.messages[jid]
                const keys = Object.keys(msgs)
                if (keys.length > 20) {
                    const toDelete = keys.length - 20
                    for (let i = 0; i < toDelete; i++) {
                        delete msgs[keys[i]]
                    }
                }
            }
        }
        if (global.gc) {
            global.gc()
        }
    } catch (e) {}
}, 15 * 60 * 1000)

conn.ev.on('creds.update', saveCreds)

let isPairingRequested = false
async function requestPairing() {
    if (!global.conn || global.conn.authState?.creds?.registered || global.conn.authState?.creds?.me || isPairingRequested) return
    isPairingRequested = true
    if (!fs.existsSync(global.authFile)) fs.mkdirSync(global.authFile, { recursive: true })
    const pairingNumber = process.env.SENNA_PAIR_NUMBER || global.botNumber?.[0] || global.owner?.[0]?.[0]
    if (!pairingNumber) {
        console.log('❌ Nenhum número configurado. Execute: npx senna-bot init')
        return
    }
    try {
        let code = await global.conn.requestPairingCode(pairingNumber)
        code = code?.match(/.{1,4}/g)?.join("-") || code
        console.log('\n========================================')
        console.log(`📱 NÚMERO DE PAREAMENTO: +${pairingNumber}`)
        console.log(`🔑 CÓDIGO DE PAREAMENTO: ${code}`)
        console.log('========================================\n')
    } catch (err) {
        console.error('❌ Erro ao solicitar código de pareamento:', err.message)
        setTimeout(() => { isPairingRequested = false }, 5000)
    }
}

if (!conn.authState?.creds?.registered && !conn.authState?.creds?.me) {
    setTimeout(requestPairing, 3000)
}

conn.isInit = false

if (!opts['test']) {
  setInterval(async () => {
    if (global.db.data) await global.db.write().catch(console.error)
    try {
      clearTmp()
    } catch (e) { console.error(e) }
  }, 60 * 1000)
}

async function clearTmp() {
  const dirs = [tmpdir(), join(__dirname, './tmp')]
  const now = Date.now()
  for (const dir of dirs) {
    try {
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
      const files = await fs.promises.readdir(dir)
      for (const file of files) {
        try {
          const filePath = join(dir, file)
          const stats = await fs.promises.stat(filePath)
          if (stats.isFile() && (now - stats.mtimeMs >= 1000 * 60 * 1)) {
            await fs.promises.unlink(filePath)
          }
        } catch (e) {}
      }
    } catch (e) {}
  }
}

async function connectionUpdate(update) {
  const { connection, lastDisconnect, qr } = update

  if (qr) {
    try {
      await qrcode.toFile('./qr.png', qr)
      console.log('📸 QR Code salvo em ./qr.png')
    } catch (e) {}
    if (!global.conn?.authState?.creds?.registered && !global.conn?.authState?.creds?.me) {
      requestPairing()
    }
  }

  if (connection === 'close') {
    const statusCode = lastDisconnect?.error?.output?.statusCode
    const isBanned = statusCode === 403
    const isReplaced = statusCode === 405
    const isLoggedOut = statusCode === 401 || statusCode === DisconnectReason.loggedOut
    const isBadSession = statusCode === 402

    if (isBanned || isReplaced) {
      console.log('❌------------------------------------------------------------❌')
      if (isBanned) {
        console.log('❌ O NÚMERO ASSOCIADO AO BOT FOI BANIDO DO WHATSAPP!')
      } else {
        console.log('❌ CONEXÃO SUBSTITUÍDA! OUTRO APARELHO SE CONECTOU A ESTA CONTA.')
      }
      console.log('❌ Reconexão automática desativada para evitar sobrecarga no servidor.')
      console.log('❌------------------------------------------------------------❌')

      try {
        global.conn.ws.close()
      } catch (e) {}
      try {
        global.conn.ev.removeAllListeners()
      } catch (e) {}
      return
    }

    if (isLoggedOut || isBadSession) {
      console.log('❌ Sessão deslogada ou inválida (401). Limpando chaves e reiniciando processo...')
      try {
        const files = fs.readdirSync(global.authFile)
        for (const file of files) {
          fs.unlinkSync(path.join(global.authFile, file))
        }
      } catch (e) {}
      process.exit(1)
    }

    console.log(`♻ Reconectando... (código: ${statusCode || 'desconhecido'})`)
    await new Promise(r => setTimeout(r, 3000))
    global.reloadHandler(true)
  }

  if (connection === 'open') {
    console.log('🟢 BOT CONECTADO')

    // Reabre os sub-bots (clones) que já estavam conectados: um restart do Senna não derruba mais os clones
    if (!global.__subBotsRestored) {
      global.__subBotsRestored = true
      setTimeout(async () => {
        try {
          const { restoreSubBots } = await import('./plugins/bebot-bebot.js')
          const n = await restoreSubBots(global.conn)
          if (n) console.log(`🤖 ${n} sub-bot(s) restaurado(s)`)
        } catch (e) { console.error('Erro restaurando sub-bots:', e.message) }
      }, 10000)
    }

    if (global.db.data) await global.db.write().catch(console.error)

    try {
      await global.conn.sendPresenceUpdate('available')
    } catch (e) {
      console.error('Erro ao enviar status de presença online:', e)
    }
  }
}

process.on('uncaughtException', console.error)

let isInit = true;
let handler = await import('./handler.js')
global.reloadHandler = async function (restatConn) {
  try {
    const Handler = await import(`./handler.js?update=${Date.now()}`).catch(console.error)
    if (Object.keys(Handler || {}).length) handler = Handler
  } catch (e) {
    console.error(e)
  }

 if (restatConn) {
  try { global.conn.ws.close() } catch {}
  conn.ev.removeAllListeners()

  isPairingRequested = false
  global.conn = makeWASocket(connectionOptions)

  store.bind(global.conn)
  global.conn.store = store

  global.conn.ev.on('creds.update', saveCreds)

  isInit = true
}

  if (!isInit) {
    if (conn.handler) conn.ev.off('messages.upsert', conn.handler)
    if (conn.participantsUpdate) conn.ev.off('group-participants.update', conn.participantsUpdate)
    if (conn.groupsUpdate) conn.ev.off('groups.update', conn.groupsUpdate)
    if (conn.onDelete) conn.ev.off('message.delete', conn.onDelete)
    if (conn.connectionUpdate) conn.ev.off('connection.update', conn.connectionUpdate)
    if (conn.credsUpdate) conn.ev.off('creds.update', conn.credsUpdate)
    if (conn.messagesUpdateHandler) conn.ev.off('messages.update', conn.messagesUpdateHandler)
  }

  conn.welcome = 'Hola, @user\nBienvenido(a) al grupo @group 🎉'
  conn.bye = 'Adiós @user 👋'
  conn.spromote = '@user ahora es administrador 🛡️'
  conn.sdemote = '@user ya no es administrador'
  conn.sDesc = '📝 *La descripción del grupo fue actualizada:*\n\n@desc'
  conn.sSubject = '📢 *El nombre del grupo cambió a:*\n\n@group'
  conn.sIcon = '🖼️ *La foto del grupo fue actualizada.*'
  conn.sRevoke = '🔗 *El enlace del grupo fue restablecido:*\n\n@revoke'
  conn.handler = handler.handler.bind(global.conn)
  conn.participantsUpdate = handler.participantsUpdate.bind(global.conn)
  conn.groupsUpdate = handler.groupsUpdate.bind(global.conn)
  conn.connectionUpdate = connectionUpdate.bind(global.conn)
  conn.credsUpdate = saveCreds.bind(global.conn, true)

  conn.ev.on('messages.upsert', conn.handler)
  conn.ev.on('group-participants.update', conn.participantsUpdate)
  conn.ev.on('groups.update', conn.groupsUpdate)
  conn.ev.on('connection.update', conn.connectionUpdate)
  conn.ev.on('creds.update', conn.credsUpdate)

  conn.messagesUpdateHandler = async (updates) => {
    for (const update of updates) {
      try {
        await handler.deleteUpdate.call(conn, update)
      } catch (e) {
        console.error('Error en delete listener:', e)
      }
    }
  }
  conn.ev.on('messages.update', conn.messagesUpdateHandler)

  isInit = false
  return true
}

const pluginFolder = global.__dirname(join(__dirname, './plugins/index'))
const pluginFilter = filename => /\.js$/.test(filename)
global.plugins = {}

async function filesInit() {
  const start = Date.now()

  let ok = 0
  let fail = 0

  if (!fs.existsSync(pluginFolder)) {
    fs.mkdirSync(pluginFolder, { recursive: true })
  }

  for (let filename of readdirSync(pluginFolder).filter(pluginFilter)) {
    try {
      let file = global.__filename(join(pluginFolder, filename))
      const module = await import(file)
      global.plugins[filename] = module.default || module
      ok++
    } catch (e) {
      console.log(chalk.red(`❌ Error en ${filename}`))
      fail++
      delete global.plugins[filename]
    }
  }

  const end = Date.now()

  console.log(
    chalk.cyan('━━━━━━━━━━━━━━━━━━━━━━━━━━') + '\n' +
    chalk.white('📦 Plugins detectados: ') + chalk.bold(ok + fail) + '\n' +
    chalk.green('🟢 Correctos: ') + chalk.bold.green(ok) + '\n' +
    chalk.red('🔴 Con error: ') + chalk.bold.red(fail) + '\n' +
    chalk.magenta('⚡ Tiempo: ') + chalk.bold.magenta(`${end - start}ms`) + '\n' +
    chalk.cyan.bold('━━━━━━━━━━━━━━━━━━━━━━━━━━')
  )
}

filesInit()

process.on('unhandledRejection', (err) => {
    if (String(err?.message || err).includes('rate-overlimit')) {
        console.warn('[rate-overlimit] WhatsApp limitou as requisições; ignorando esta.')
        return
    }
    console.error('UNHANDLED:', err)
})

global.reload = async (_ev, filename) => {
  if (!pluginFilter(filename)) return

  const start = Date.now()
  const filePath = join(pluginFolder, filename)
  const dir = global.__filename(filePath, true)

  const isExisting = filename in global.plugins
  const exists = existsSync(dir)

  try {

    if (!exists) {
      if (isExisting) {
        delete global.plugins[filename]
        console.log(chalk.red(`🗑 Plugin eliminado → ${filename}`))
      }
      return
    }

    const code = readFileSync(dir, 'utf8')
    const err = syntaxerror(code, filename, {
      sourceType: 'module',
      allowAwaitOutsideFunction: true
    })

    if (err) {
  const { line, column, message } = err

  const lines = code.split('\n')
  const errorLine = lines[line - 1]

  console.log(
    chalk.red.bold(`❌ Error de sintaxis en ${filename}`) +
    `\n${chalk.yellow(`📍 Línea: ${line}, Columna: ${column}`)}` +
    `\n${chalk.gray(message)}` +
    `\n\n${chalk.white(errorLine)}` +
    `\n${' '.repeat(column - 1)}${chalk.red('^')}`
  )

  return
}

    const module = await import(`${global.__filename(dir)}?update=${Date.now()}`)
    global.plugins[filename] = module.default || module

    const end = Date.now()

    if (isExisting) {
      console.log(
        chalk.cyan(`♻ Plugin recargado → ${filename}`) +
        chalk.gray(` (${end - start}ms)`)
      )
    } else {
      console.log(
        chalk.green(`✨ Nuevo plugin → ${filename}`) +
        chalk.gray(` (${end - start}ms)`)
      )
    }

  } catch (e) {
    console.log(
      chalk.red.bold(`❌ Error cargando ${filename}`) +
      '\n' +
      chalk.gray(e.message)
    )
  } finally {

    global.plugins = Object.fromEntries(
      Object.entries(global.plugins).sort(([a], [b]) => a.localeCompare(b))
    )
  }
}

Object.freeze(global.reload)
watch(pluginFolder, global.reload)
await global.reloadHandler()

async function _quickTest() {
  const start = Date.now()

  const check = (cmd, args = []) => {
    return new Promise(resolve => {
      const p = spawn(cmd, args)
      p.on('close', code => resolve(code !== 127))
      p.on('error', () => resolve(false))
    })
  }

  const [ffmpeg, ffmpegWebp, convert, magick, gm] = await Promise.all([
    check('ffmpeg'),
    check('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-filter_complex', 'color', '-frames:v', '1', '-f', 'webp', '-']),
    check('convert'),
    check('magick'),
    check('gm')
  ])

  const imageMagick = convert || magick || gm

  global.support = Object.freeze({
    ffmpeg,
    ffmpegWebp,
    imageMagick
  })

  const end = Date.now()

  console.log(
    chalk.cyan.bold('━━━━━━━━━━━━━━━━━━━━━━') + '\n' +
    chalk.yellow.bold('🔎 SISTEMA CHECK') + '\n' +
    chalk.cyan('━━━━━━━━━━━━━━━━━━━━━━') + '\n' +
    `🎬 FFmpeg        : ${ffmpeg ? chalk.green('✔ OK') : chalk.red('✖ FAIL')}\n` +
    `🖼 WebP Support  : ${ffmpegWebp ? chalk.green('✔ OK') : chalk.red('✖ FAIL')}\n` +
    `🧰 ImageMagick   : ${imageMagick ? chalk.green('✔ OK') : chalk.red('✖ FAIL')}\n` +
    chalk.cyan('━━━━━━━━━━━━━━━━━━━━━━') + '\n' +
    chalk.magenta(`⚡ Tiempo: ${end - start}ms`) + '\n' +
    chalk.cyan.bold('━━━━━━━━━━━━━━━━━━━━━━')
  )

  if (!ffmpeg)
    conn.logger.warn('Instala FFmpeg para enviar videos.')

  if (ffmpeg && !ffmpegWebp)
    conn.logger.warn('FFmpeg no tiene soporte WebP (stickers animados pueden fallar).')

  if (!imageMagick)
    conn.logger.warn('Instala ImageMagick o GraphicsMagick para stickers.')
}

_quickTest()
  .then(() => console.log('✅ Prueba rápida realizada!'))
  .catch(console.error)
