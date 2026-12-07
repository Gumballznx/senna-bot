import { megaSend, megaFolderSend, isMegaFolder } from '../lib/cloud/mega.js'
import { senaIO } from '../lib/cloudio.js'
import { policyFor, diamondGate, noDiamondsText } from '../lib/downloadPolicy.js'

let handler = async (m, { conn, args, isOwner, isPrems, usedPrefix }) => {
    if (!args[0]) throw `✳️ Insira um link do MEGA (arquivo ou pasta)`
    const policy = policyFor({ isOwner, isPrems })
    const gate = diamondGate(isMegaFolder(args[0]) ? 'mega-pasta' : 'mega', global.db.data.users[m.sender], policy)
    if (!gate.ok) throw noDiamondsText(usedPrefix)
    m.react(rwait)
    try {
        const tracker = { sent: false }
        const io = senaIO(conn, m, policy, tracker)
        if (isMegaFolder(args[0])) await megaFolderSend(io, args[0])
        else await megaSend(io, args[0])
        if (tracker.sent && gate.charge()) m.reply(`Usaste *${gate.cost}* 💎`)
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
handler.premium = true

handler.menuDiamond = true // só para o menu mostrar (ⓓ); a cobrança é feita por lib/diamondCharge.js

export default handler
