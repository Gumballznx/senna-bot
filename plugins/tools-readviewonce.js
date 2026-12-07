import { downloadQuotedMedia } from '../lib/viewOnce.js'

let handler = async (m, { conn, usedPrefix, command }) => {
    if (!m.quoted) throw `✳️ Responde a un mensaje de visualización única (foto, video o audio) con *${usedPrefix + command}*.`
    const r = await downloadQuotedMedia(m, conn)
    if (!r) {
        throw `⚠️ No pude obtener ese archivo.\n\nWhatsApp solo entrega la visualización única al bot si se recibió *después* de que el bot estuviera en el grupo, y desaparece cuando el dispositivo dueño la abre. Si es el caso, pide que la reenvíen.`
    }
    const opts = r.type === 'audio' ? { asAudio: true, ptt: false } : {}
    await conn.sendFile(m.chat, r.buffer, r.type === 'video' ? 'video.mp4' : r.type === 'audio' ? 'audio.mp3' : 'foto.jpg', r.caption, m, false, opts)
}
handler.help = ['ver', 'readvo', 'rvo']
handler.tags = ['tools']
handler.command = ['readviewonce', 'read', 'ver', 'readvo', 'rvo']

export default handler
