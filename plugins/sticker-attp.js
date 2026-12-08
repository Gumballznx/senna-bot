import { sticker } from '../lib/sticker.js'
import { diamondCheck, diamondCharge } from '../lib/diamondCharge.js'
let handler = async (m, { conn, text, usedPrefix, command, isPrems, isOwner }) => {
	if (!text) throw `✳️ _Insira el texto_\n\n📌Ejemplo *${usedPrefix + command}* senna`

	diamondCheck(m, { isPrems, isOwner, usedPrefix })
     let stiker = await sticker(null, global.API('fgmods', '/api/maker/attp', { text }, 'apikey'), global.packname, global.author)
    if (stiker) { await conn.sendFile(m.chat, stiker, 'sticker.webp', '', m ); diamondCharge(m, { isPrems, isOwner }, 1); return }
    throw stiker.toString()
}
handler.help = ['attp <text>']
handler.tags = ['sticker']
handler.command = ['attp']

handler.menuDiamond = true // só para o menu mostrar (ⓓ); a cobrança é feita por lib/diamondCharge.js

export default handler
