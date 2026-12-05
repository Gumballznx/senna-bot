import fg from 'fg-senna'
import axios from 'axios'
import fs from 'fs'
import path from 'path'
import { sendVideoSmart } from '../lib/sendVideo.js'

// .feed: sorteia um vídeo/foto. Baixa o arquivo para o disco (com tentativas) antes de enviar e avisa quando falha.
let handler = async (m, { conn }) => {
    m.react(rwait)
    const dir = path.join(process.cwd(), 'tmp')
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })

    let ultimoErro = null
    for (let tentativa = 1; tentativa <= 4; tentativa++) {
        let file = null
        try {
            const url = await fg.feed()
            if (!url || typeof url !== 'string') throw new Error('a fonte não devolveu um link')
            const res = await axios.get(url, {
                responseType: 'arraybuffer',
                timeout: 60000,
                maxContentLength: 100 * 1024 * 1024,
                headers: { 'User-Agent': 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/124 Mobile Safari/537.36', Accept: '*/*' }
            })
            const buf = Buffer.from(res.data)
            if (buf.length < 1000) throw new Error('arquivo vazio')
            const mime = String(res.headers['content-type'] || '')
            const isVideo = /video/i.test(mime) || /\.(mp4|mov|webm|mkv)(\?|$)/i.test(url)
            file = path.join(dir, `feed_${Date.now()}.${isVideo ? 'mp4' : 'jpg'}`)
            fs.writeFileSync(file, buf)
            if (isVideo) await sendVideoSmart(conn, m.chat, file, 'feed.mp4', '✅ *Resultado* 😈', m)
            else await conn.sendFile(m.chat, file, 'feed.jpg', '✅ *Resultado* 😈', m)
            m.react(done)
            return
        } catch (e) {
            ultimoErro = e
            console.error(`[feed] tentativa ${tentativa} falhou:`, e?.message || e)
        } finally {
            if (file) try { fs.unlinkSync(file) } catch (_) {}
        }
    }
    m.react('❌')
    m.reply(`❎ Não consegui enviar o vídeo agora (${ultimoErro?.message || 'erro desconhecido'}). Tente de novo em instantes.`)
}

handler.help = ['feed']
handler.tags = ['img']
handler.command = ['feed', 'fua', 'antojito']

export default handler
