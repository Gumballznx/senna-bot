import { sticker } from '../lib/sticker.js'
import fg from 'fg-senna'
import { diamondCheck, diamondCharge } from '../lib/diamondCharge.js'
let handler = async (m, { conn, text, usedPrefix, command, isPrems, isOwner }) => {

    if (!text) throw `📌 Ejemplo *${usedPrefix + command}* senna`
    diamondCheck(m, { isPrems, isOwner, usedPrefix })
    let color = '2FFF2E'
    let res = await fg.ttp(text, color)
    let stiker = await sticker(null, res.result, global.packname, global.author)
    if (stiker) { await conn.sendFile(m.chat, stiker, '', '', m); diamondCharge(m, { isPrems, isOwner }, 1); return }
    throw stiker.toString()
}
handler.help = ['ttp <text>']
handler.tags = ['sticker']
handler.command = ['ttp']

handler.menuDiamond = true // só para o menu mostrar (ⓓ); a cobrança é feita por lib/diamondCharge.js

export default handler
