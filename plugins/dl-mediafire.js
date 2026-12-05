import { mediafireSend, mediafireFolderSend, isMediafireFolder } from '../lib/cloud/mediafire.js'
import { senaIO } from '../lib/cloudio.js'
import { policyFor } from '../lib/downloadPolicy.js'

let handler = async (m, { conn, args, isOwner, isPrems }) => {
  if (!args[0]) throw '✳️ Insira link do Mediafire (arquivo ou pasta)'
  if (!args[0].match(/mediafire/gi)) throw '❎ Insira link do Mediafire'
  m.react(rwait)
  try {
    const io = senaIO(conn, m, policyFor({ isOwner, isPrems }))
    if (isMediafireFolder(args[0])) await mediafireFolderSend(io, args[0])
    else await mediafireSend(io, args[0])
    m.react(done)
  } catch (e) {
    console.error('[mediafire] erro:', e)
    m.react('❌')
    m.reply(`❎ Erro ao baixar do Mediafire: ${e.message}${/limite/.test(e.message) ? policyFor({ isOwner, isPrems }).limitHint : ''}`)
  }
}
handler.help = ['mediafire <url>']
handler.tags = ['dl', 'prem']
handler.command = ['mediafire', 'mfire']
handler.diamond = true
handler.premium = false

export default handler
