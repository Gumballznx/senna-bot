import { downloadQuotedMedia } from '../lib/viewOnce.js'

let handler = async (m, { conn, usedPrefix, command }) => {
    if (!m.quoted) throw `✳️ Responda a uma mensagem de visualização única (foto, vídeo ou áudio) com *${usedPrefix + command}*.`
    const r = await downloadQuotedMedia(m, conn)
    if (!r) {
        throw `⚠️ Não consegui pegar essa mídia.\n\nO WhatsApp só entrega a visualização única ao bot se ela for recebida *depois* que o bot estava no grupo, e some quando o aparelho dono a abre. Se for o caso, peça para reenviar.`
    }
    const opts = r.type === 'audio' ? { asAudio: true, ptt: false } : {}
    await conn.sendFile(m.chat, r.buffer, r.type === 'video' ? 'video.mp4' : r.type === 'audio' ? 'audio.mp3' : 'foto.jpg', r.caption, m, false, opts)
}
handler.help = ['ver', 'readvo', 'rvo']
handler.tags = ['tools']
handler.command = ['readviewonce', 'read', 'ver', 'readvo', 'rvo']

export default handler
