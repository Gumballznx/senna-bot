import { githubSend } from '../lib/cloud/github.js'
import { senaIO } from '../lib/cloudio.js'
import { policyFor } from '../lib/downloadPolicy.js'

// Repositório inteiro (zip), branch/tag, subpasta, arquivo (/blob/) ou arquivo de release.
let handler = async (m, { conn, args, usedPrefix, command, isOwner, isPrems }) => {
    if (!args[0])
        throw `Ingresa un enlace de GitHub\n\n📌 Ejemplos:\n*${usedPrefix + command}* https://github.com/Gumballznx/senna-bot\n*${usedPrefix + command}* https://github.com/Gumballznx/senna-bot/tree/main/plugins`
    m.react(rwait)
    try {
        await githubSend(senaIO(conn, m, policyFor({ isOwner, isPrems })), args[0])
        m.react(done)
    } catch (e) {
        console.error('[gitclone] erro:', e)
        m.react('❌')
        m.reply(`❎ Error al descargar de GitHub: ${e.message}${/l[ií]mite/i.test(e.message) ? policyFor({ isOwner, isPrems }).limitHint : ''}`)
    }
}
handler.help = ['gitclone <url>']
handler.tags = ['dl']
handler.command = ['gitclone']
handler.diamond = true

export default handler
