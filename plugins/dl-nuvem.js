import { findCloudLink, cloudSend } from '../lib/cloud/cloudlinks.js'
import { senaIO } from '../lib/cloudio.js'
import { policyFor, diamondGate, noDiamondsText } from '../lib/downloadPolicy.js'

// Comando manual para qualquer link suportado (arquivo ou pasta), mesmo com o download automático desligado.
let handler = async (m, { conn, text, usedPrefix, command, isOwner, isPrems }) => {
    if (!text) throw `✳️ Mande o link.\n\n📌 Funciona com: Google Drive, MEGA, MediaFire, Dropbox, Yandex Disk, pCloud, GitHub e npm (arquivo ou pasta; pastas vão em .zip).\n\nExemplo: *${usedPrefix + command}* https://www.mediafire.com/folder/...`
    const hit = findCloudLink(text)
    if (!hit) throw `❎ Não reconheci esse link.\n\nSuportados: Google Drive, MEGA, MediaFire, Dropbox, Yandex Disk, pCloud, GitHub e npm.`
    const policy = policyFor({ isOwner, isPrems })
    const gate = diamondGate(hit.id, global.db.data.users[m.sender], policy)
    if (gate.premiumOnly) throw `🔒 ${hit.label} é só para *premium*. Use *${usedPrefix}premium* para ver os planos.`
    if (!gate.ok) throw noDiamondsText(usedPrefix)
    m.react(rwait)
    try {
        const tracker = { sent: false }
        await cloudSend(senaIO(conn, m, policy, tracker), hit)
        if (tracker.sent && gate.charge()) m.reply(`Usaste *${gate.cost}* 💎`)
        m.react(done)
    } catch (e) {
        console.error(`[nuvem] ${hit.label}:`, e)
        m.react('❌')
        m.reply(`❎ Erro ao baixar do ${hit.label}: ${e.message}${/limite/.test(e.message) ? policy.limitHint : ''}`)
    }
}
handler.help = ['nuvem <enlace>', 'pasta <enlace>']
handler.tags = ['dl']
handler.command = ['nuvem', 'pasta', 'cloud', 'dlpasta']

handler.menuDiamond = true // só para o menu mostrar (ⓓ); a cobrança é feita por lib/diamondCharge.js

export default handler
