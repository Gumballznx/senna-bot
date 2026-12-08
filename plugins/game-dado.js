import axios from 'axios'
import { addExif } from '../lib/sticker.js'

// Figurinhas prontas de dado (links externos). O nome do pacote/autor vem GRAVADO dentro de cada .webp ("dylux-bot • @fg98"),
// então baixamos o arquivo e regravamos o nome do pacote do bot antes de enviar.
const da = [
  'https://tinyurl.com/gdd01',
  'https://tinyurl.com/gdd02',
  'https://tinyurl.com/gdd003',
  'https://tinyurl.com/gdd004',
  'https://tinyurl.com/gdd05',
  'https://tinyurl.com/gdd006'
];
let handler = async (m, { conn }) => {
  const url = pickRandom(da)
  let figurinha = null
  try {
    const r = await axios.get(url, { responseType: 'arraybuffer', timeout: 15000, maxRedirects: 5 })
    const buf = Buffer.from(r.data)
    if (buf.length > 0 && buf.slice(0, 4).toString() === 'RIFF') {
      figurinha = await addExif(buf, global.packname, global.author)
    }
  } catch (e) {
    console.log('[dado] não consegui regravar o nome do pacote; enviando o original:', e?.message)
  }
  conn.sendFile(m.chat, figurinha || url, 'dado.webp', '', m)
}
handler.help = ['dado']
handler.tags = ['game']
handler.command = ['dado', 'dados']

export default handler

function pickRandom(list) {
  return list[Math.floor(list.length * Math.random())]
}
