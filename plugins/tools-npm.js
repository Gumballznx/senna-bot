import { npmSend } from '../lib/cloud/npmpkg.js'
import { senaIO } from '../lib/cloudio.js'
import { policyFor } from '../lib/downloadPolicy.js'

// .npm <pacote ou link npmjs.com>: manda o .tgz oficial do pacote com um resumo.
let handler = async (m, { conn, text, isOwner, isPrems }) => {
  if (!text) throw '✳️ Insira o nome de um pacote (ex.: axios, @whiskeysockets/baileys ou axios@1.7.0) ou o link do npmjs.com'
  m.react(rwait)
  try {
    await npmSend(senaIO(conn, m, policyFor({ isOwner, isPrems })), text.trim())
    m.react(done)
  } catch (err) {
    m.react('❌')
    m.reply(`✳️ Erro: ${err.message}`)
  }
}

handler.help = ['npm <paquete>']
handler.tags = ['tools']
handler.command = ['npm', 'npmdl', 'npmsearch']

export default handler
