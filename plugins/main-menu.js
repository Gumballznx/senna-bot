import { promises } from 'fs'
import { join } from 'path'
import { xpRange } from '../lib/levelling.js'
let tags = {
  'main': 'INFORMACIÓN',
  'bebot': 'SUB BOTS',
  'game': 'JUEGOS',
  'econ': 'NIVEL Y ECONOMÍA',
  'rg': 'REGISTRO',
  'sticker': 'STICKERS',
  'img': 'IMÁGENES',
  'prem': 'PREMIUM',
  'group': 'GRUPOS',
  'nable': 'ACTIVAR / DESACTIVAR',
  'nime': 'ANIME',
  'dl': 'DESCARGAS',
  'tools': 'HERRAMIENTAS',
  'fun': 'DIVERSIÓN',
  'cmd': 'BASE DE DATOS',
  'nsfw': 'NSFW +18',
  'ansfw': 'NSFW ANIME',
  'owner': 'PROPIETARIO',
}
const defaultMenu = {
  before: `
◈ ━━━━━ *%botname* ━━━━━ ◈

👋🏻 ¡Hola! *%name*
👥 Usuarios : %totalreg
🟢 Tiempo activo : %muptime
%sbot
▢ AGREGAR
• https://wa.me/%ownernum
────────────
%readmore
  ≡ *LISTA DE MENÚS*

Ⓟ = Premium
ⓓ = Diamantes
`.trimStart(),
  header: '┌─⊷ *%category*',
  body: '▢ %cmd %isdiamond %isPremium',
  footer: '└───────────\n',
  after: `
`,
}
let handler = async (m, { conn, usedPrefix: _p, __dirname }) => {
  try {
    let _package = JSON.parse(await promises.readFile(join(__dirname, '../package.json')).catch(_ => ({}))) || {}
    let { exp, diamond, level, role } = global.db.data.users[m.sender]
    let { min, xp, max } = xpRange(level, global.multiplier)
    let name = await conn.getName(m.sender)

    let _uptime = process.uptime() * 1000
    let uptime = clockString(_uptime)
    let muptime = uptime
    let totalreg = Object.keys(global.db.data.users).length
    let rtotalreg = Object.values(global.db.data.users).filter(user => user.registered == true).length
    let help = Object.values(global.plugins).filter(plugin => !plugin.disabled).map(plugin => {
      // comandos de dono/moderador vão todos para PROPIETARIO (o menu não mistura com as outras seções)
      const ownerOnly = !!(plugin.rowner || plugin.owner || plugin.mods)
      return {
        help: Array.isArray(plugin.tags) ? plugin.help : [plugin.help],
        tags: ownerOnly ? ['owner'] : (Array.isArray(plugin.tags) ? plugin.tags : [plugin.tags]),
        prefix: 'customPrefix' in plugin,
        diamond: plugin.diamond || plugin.menuDiamond,
        premium: plugin.premium,
        enabled: !plugin.disabled,
      }
    })
    for (let plugin of help)
      if (plugin && 'tags' in plugin)
        for (let tag of plugin.tags)
          if (!(tag in tags) && tag) tags[tag] = tag
    conn.menu = conn.menu ? conn.menu : {}
    let before = conn.menu.before || defaultMenu.before
    let header = conn.menu.header || defaultMenu.header
    let body = conn.menu.body || defaultMenu.body
    let footer = conn.menu.footer || defaultMenu.footer
    let after = conn.menu.after || defaultMenu.after
    let _text = [
      before,
      ...Object.keys(tags).map(tag => {
        return header.replace(/%category/g, tags[tag]) + '\n' + [
          ...help.filter(menu => menu.tags && menu.tags.includes(tag) && menu.help).map(menu => {
            return menu.help.map(help => {
              return body.replace(/%cmd/g, menu.prefix ? help : '%p' + help)
                .replace(/%isdiamond/g, menu.diamond ? '(ⓓ)' : '')
                .replace(/%isPremium/g, menu.premium ? '(Ⓟ)' : '')
                .trim()
            }).join('\n')
          }),
          footer
        ].join('\n')
      }),
      after
    ].join('\n')
    let text = typeof conn.menu == 'string' ? conn.menu : typeof conn.menu == 'object' ? _text : ''
    let replace = {
      '%': '%',
      p: _p, uptime, muptime,
      me: await conn.getName(conn.user.jid),
      sbot: (conn.user.jid == global.conn.user.jid ? '' : `\n▢ ✨ *Sub-Bot de:*\nwa.me/${global.conn.user.jid.split`@`[0]}`),
      botname: String(global.botName || 'Senna Bot').toUpperCase(),
      ownernum: String((global.owner?.[0]?.[0] ?? global.owner?.[0]) || '').replace(/\D/g, ''),
      npmname: _package.name,
      npmdesc: _package.description,
      version: _package.version,
      exp: exp - min,
      maxexp: xp,
      totalexp: exp,
      xp4levelup: max - exp,
      github: _package.homepage ? _package.homepage.url || _package.homepage : '[unknown github url]',
      level, diamond, name, totalreg, rtotalreg, role,
      readmore: readMore
    }
    text = text.replace(new RegExp(`%(${Object.keys(replace).sort((a, b) => b.length - a.length).join`|`})`, 'g'), (_, name) => '' + replace[name])

    let pp = join(__dirname, '../src/fg_logo.jpg')

    await conn.sendFile(m.chat, pp, 'menu.jpg', text.trim(), m, null, fwc)

    m.react('📚')

  } catch (e) {
    conn.reply(m.chat, '❎ Lo siento, el menú encontró un error', m)
    throw e
  }
}

handler.command = ['menu', 'help', 'menú']
handler.register = false

export default handler

const more = String.fromCharCode(8206)
const readMore = more.repeat(4001)

function clockString(ms) {
  if (isNaN(ms) || ms < 0) ms = 0
  let d = Math.floor(ms / 86400000)
  let h = Math.floor(ms / 3600000) % 24
  let m = Math.floor(ms / 60000) % 60
  let s = Math.floor(ms / 1000) % 60
  return `${d}d ${h}h ${m}m ${s}s`
}
