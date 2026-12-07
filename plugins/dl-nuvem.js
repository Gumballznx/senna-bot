import { findCloudLink, cloudSend } from '../lib/cloud/cloudlinks.js'
import { senaIO } from '../lib/cloudio.js'
import { policyFor, diamondGate, noDiamondsText } from '../lib/downloadPolicy.js'

// Comando manual para qualquer link suportado (arquivo ou pasta), mesmo com o download automático desligado.
let handler = async (m, { conn, text, usedPrefix, command, isOwner, isPrems }) => {
    if (!text) throw `✳️ Envía el enlace.\n\n📌 Funciona con: Google Drive, MEGA, MediaFire, Dropbox, Yandex Disk, pCloud, GitHub y npm (archivo o carpeta; las carpetas van en .zip).\n\nEjemplo: *${usedPrefix + command}* https://www.mediafire.com/folder/...`
    const hit = findCloudLink(text)
    if (!hit) throw `❎ No reconocí ese enlace.\n\nSoportados: Google Drive, MEGA, MediaFire, Dropbox, Yandex Disk, pCloud, GitHub y npm.`
    const policy = policyFor({ isOwner, isPrems })
    const gate = diamondGate(hit.id, global.db.data.users[m.sender], policy)
    if (gate.premiumOnly) throw `🔒 ${hit.label} es solo para *premium*. Usa *${usedPrefix}premium* para ver los planes.`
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
        m.reply(`❎ Error al descargar de ${hit.label}: ${e.message}${/l[ií]mite/i.test(e.message) ? policy.limitHint : ''}`)
    }
}
handler.help = ['nuvem <enlace>', 'pasta <enlace>']
handler.tags = ['dl']
handler.command = ['nuvem', 'pasta', 'cloud', 'dlpasta']

handler.menuDiamond = true // só para o menu mostrar (ⓓ); a cobrança é feita por lib/diamondCharge.js

export default handler
