import fg from 'fg-senna'
import axios from 'axios'
import fs from 'fs'
import path from 'path'
import { sendVideoSmart } from '../lib/sendVideo.js'

// Hosts com certificado HTTPS vencido/inválido (ex.: k.top4top.io venceu em 30/10/2026): são pulados por algumas horas
// e o sorteio escolhe outro link. A verificação do certificado NUNCA é desligada.
const hostsRuins = new Map() // host -> até quando evitar
const BLOQUEIO = 6 * 60 * 60 * 1000
const hostDe = url => { try { return new URL(url).hostname } catch { return '' } }
const hostRuim = url => { const h = hostDe(url); const t = hostsRuins.get(h); if (!t) return false; if (Date.now() > t) { hostsRuins.delete(h); return false } return true }
const erroCert = e => /certificate|CERT_|self.signed|unable to verify|ERR_TLS/i.test(`${e?.code || ''} ${e?.message || ''}`)

// .feed: sorteia um vídeo/foto. Baixa o arquivo para o disco (com tentativas) antes de enviar e avisa quando falha.
let handler = async (m, { conn }) => {
    m.react(rwait)
    const dir = path.join(process.cwd(), 'tmp')
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })

    let ultimoErro = null
    for (let tentativa = 1; tentativa <= 10; tentativa++) {
        let file = null
        let urlAtual = null
        try {
            const url = urlAtual = await fg.feed()
            if (!url || typeof url !== 'string') throw new Error('la fuente no devolvió un enlace')
            if (hostRuim(url)) { console.log(`[feed] pulando ${hostDe(url)} (certificado ruim)`); continue }
            const res = await axios.get(url, {
                responseType: 'arraybuffer',
                timeout: 60000,
                maxContentLength: 100 * 1024 * 1024,
                headers: { 'User-Agent': 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/124 Mobile Safari/537.36', Accept: '*/*' }
            })
            const buf = Buffer.from(res.data)
            if (buf.length < 1000) throw new Error('archivo vacío')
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
            if (erroCert(e) && urlAtual) { hostsRuins.set(hostDe(urlAtual), Date.now() + BLOQUEIO); console.warn(`[feed] host ${hostDe(urlAtual)} com certificado inválido; vou evitá-lo por 6 h`) }
            console.error(`[feed] tentativa ${tentativa} falhou:`, e?.message || e)
        } finally {
            if (file) try { fs.unlinkSync(file) } catch (_) {}
        }
    }
    m.react('❌')
    m.reply(`❎ No pude enviar el video ahora (${erroCert(ultimoErro) ? 'la fuente de los videos tiene un problema de certificado' : (ultimoErro?.message || 'error desconocido')}). Inténtalo de nuevo en unos instantes.`)
}

handler.help = ['feed']
handler.tags = ['img']
handler.command = ['feed', 'fua', 'antojito']

export default handler
