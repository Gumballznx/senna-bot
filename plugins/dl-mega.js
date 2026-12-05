import { megaSend, megaFolderSend, isMegaFolder } from '../lib/cloud/mega.js'
import { senaIO } from '../lib/cloudio.js'
import { policyFor } from '../lib/downloadPolicy.js'

let handler = async (m, { conn, args, isOwner, isPrems }) => {
    if (!args[0]) throw `✳️ Insira um link do MEGA (arquivo ou pasta)`
    m.react(rwait)
    try {
        const io = senaIO(conn, m, policyFor({ isOwner, isPrems }))
        if (isMegaFolder(args[0])) await megaFolderSend(io, args[0])
        else await megaSend(io, args[0])
        m.react(done)
    } catch (e) {
        console.error('[mega] erro:', e)
        m.react('❌')
        m.reply(`❎ Erro ao baixar MEGA: ${e.message}${/limite/.test(e.message) ? policyFor({ isOwner, isPrems }).limitHint : ''}`)
    }
}
handler.help = ['mega']
handler.tags = ['dl', 'prem']
handler.command = ['mega', 'megadl']
handler.premium = false

export default handler
