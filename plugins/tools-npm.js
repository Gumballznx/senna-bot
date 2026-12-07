import { npmSend } from '../lib/cloud/npmpkg.js'
import { senaIO } from '../lib/cloudio.js'
import { policyFor } from '../lib/downloadPolicy.js'

// .npm <pacote ou link npmjs.com>: manda o .tgz oficial do pacote com um resumo.
let handler = async (m, { conn, text, isOwner, isPrems }) => {
  if (!text) throw '✳️ Ingresa el nombre de un paquete (ej.: axios, @whiskeysockets/baileys o axios@1.7.0) o el enlace de npmjs.com'
  m.react(rwait)
  try {
    await npmSend(senaIO(conn, m, policyFor({ isOwner, isPrems })), text.trim())
    m.react(done)
  } catch (err) {
    m.react('❌')
    m.reply(`✳️ Error: ${err.message}`)
  }
}

handler.help = ['npm <paquete>']
handler.tags = ['tools']
handler.command = ['npm', 'npmdl', 'npmsearch']

export default handler
