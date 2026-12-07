import { mediafireSend, mediafireFolderSend, isMediafireFolder } from '../lib/cloud/mediafire.js'
import { senaIO } from '../lib/cloudio.js'
import { policyFor } from '../lib/downloadPolicy.js'

let handler = async (m, { conn, args, isOwner, isPrems }) => {
  if (!args[0]) throw '✳️ Ingresa un enlace de Mediafire (archivo o carpeta)'
  if (!args[0].match(/mediafire/gi)) throw '❎ Ingresa un enlace de Mediafire'
  m.react(rwait)
  try {
    const io = senaIO(conn, m, policyFor({ isOwner, isPrems }))
    if (isMediafireFolder(args[0])) await mediafireFolderSend(io, args[0])
    else await mediafireSend(io, args[0])
    m.react(done)
  } catch (e) {
    console.error('[mediafire] erro:', e)
    m.react('❌')
    m.reply(`❎ Error al descargar de Mediafire: ${e.message}${/l[ií]mite/i.test(e.message) ? policyFor({ isOwner, isPrems }).limitHint : ''}`)
  }
}
handler.help = ['mediafire <url>']
handler.tags = ['dl', 'prem']
handler.command = ['mediafire', 'mfire']
handler.diamond = true
handler.premium = true

export default handler
