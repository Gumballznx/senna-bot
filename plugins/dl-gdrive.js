import { driveSend, driveFolderSend, driveFolderId } from '../lib/cloud/gdrive.js'
import { senaIO } from '../lib/cloudio.js'
import { policyFor, diamondGate, noDiamondsText } from '../lib/downloadPolicy.js'

let handler = async (m, { conn, args, isOwner, isPrems, usedPrefix }) => {
	if (!args[0]) throw `✳️ Ingresa un enlace de Google Drive (archivo o carpeta)`
	const policy = policyFor({ isOwner, isPrems })
	const isFolder = /\/folders\/|folderview/i.test(args[0]) && driveFolderId(args[0])
	const gate = diamondGate(isFolder ? 'gdrive-pasta' : 'gdrive', global.db.data.users[m.sender], policy)
	if (!gate.ok) throw noDiamondsText(usedPrefix)
	m.react(rwait)
	try {
		const tracker = { sent: false }
		const io = senaIO(conn, m, policy, tracker)
		if (isFolder) await driveFolderSend(io, args[0])
		else await driveSend(io, args[0])
		if (tracker.sent && gate.charge()) m.reply(`Usaste *${gate.cost}* 💎`)
		m.react(done)
	} catch (e) {
		console.error('[gdrive] erro:', e)
		m.react('❌')
		m.reply(`❎ Error al descargar de Google Drive: ${e.message}${/l[ií]mite/i.test(e.message) ? policyFor({ isOwner, isPrems }).limitHint : ''}`)
	}
}
handler.help = ['gdrive']
handler.tags = ['dl', 'prem']
handler.command = ['gdrive']
handler.premium = true

handler.menuDiamond = true // só para o menu mostrar (ⓓ); a cobrança é feita por lib/diamondCharge.js

export default handler
