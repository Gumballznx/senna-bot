import fg from 'fg-senna'
import fs from 'fs'
import path from 'path'
import { exec } from 'child_process'
import { promisify } from 'util'

const execAsync = promisify(exec)

let handler = async (m, { conn, text, args, usedPrefix, command }) => {
  if (!args[0]) throw `✳️ Ingresa un enlace de Instagram`
  m.react(rwait)

  let success = false
  const link = args[0].split('?')[0] // remove ?igsh=, ?dlrf=, ?mdxt= etc.

  try {
    // Mesma API do fg.igdl, mas com TODOS os itens do carrossel
    let data = null
    try {
      const axiosIg = (await import('axios')).default
      const { data: all } = await axiosIg.get(`https://backend1.tioo.eu.org/igdl?url=${encodeURIComponent(link)}`, { timeout: 12000 })
      if (Array.isArray(all) && all.length) data = { result: all.map(i => ({ url: i.url })) }
    } catch (e) { var igApiDown = true }
    // fg.igdl usa a mesma API; se ela caiu, não adianta esperar por ele
    if (!data && typeof igApiDown === 'undefined') data = await Promise.race([
      fg.igdl(link),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 20000))
    ]).catch(() => null)
    if (data) {
      let urls = []
      if (data.result && Array.isArray(data.result) && data.result.length >= 1) {
        urls = data.result.map(i => i.url || i.dl_url).filter(Boolean)
      } else if (data.dl_url) {
        urls = [data.dl_url]
      } else if (data.url) {
        urls = [data.url]
      }

      if (urls.length >= 1) {
        const axios = (await import('axios')).default
        const sharp = (await import('sharp')).default
        for (let url of urls) {
          try {
            const res = await axios.get(url, {
              responseType: 'arraybuffer',
              headers: { 'User-Agent': 'TelegramBot (like TwitterBot)' },
              timeout: 20000
            })
            let buffer = Buffer.from(res.data)
            const isVideo = url.includes('.mp4') || (res.headers['content-type'] && res.headers['content-type'].includes('video')) || buffer.toString('utf8', 4, 12).includes('ftyp')
            if (!isVideo) {
              if (buffer.slice(0, 4).toString() === 'RIFF') {
                try {
                  buffer = await sharp(buffer).jpeg({ quality: 92 }).toBuffer()
                } catch (_) {}
              }
              await conn.sendFile(m.chat, buffer, 'instagram.jpg', `✅ Resultado`, m, null, fwc)
            } else {
              await conn.sendFile(m.chat, buffer, 'instagram.mp4', `✅ Resultado`, m, null, fwc)
            }
            success = true
          } catch (dlErr) {
            console.error('❌ [IGDL] Erro ao baixar buffer:', dlErr.message)
          }
        }
        if (success) {
          m.react(done)
          return
        }
      }
    }
  } catch (e) {
    console.error('❌ [IGDL] fg-senna falhou:', e.message)
  }

  const TEMP_DIR = path.join(process.cwd(), 'tmp')
  if (!fs.existsSync(TEMP_DIR)) fs.mkdirSync(TEMP_DIR, { recursive: true })
  const rawPath = path.join(TEMP_DIR, `ig_raw_${Date.now()}.mp4`)
  const finalPath = path.join(TEMP_DIR, `ig_${Date.now()}.mp4`)

  let cookiesFlag = ''
  const cookiesPath = path.join(process.cwd(), 'cookies.txt')
  if (fs.existsSync(cookiesPath)) cookiesFlag = `--cookies "${cookiesPath}"`

  try {
    await execAsync(`yt-dlp ${cookiesFlag} -f "bestvideo[vcodec^=avc]+bestaudio/best[vcodec^=avc]/bestvideo+bestaudio/best" --merge-output-format mp4 -o "${rawPath}" "${link}"`, { timeout: 90000 })
    if (fs.existsSync(rawPath)) {
      let codec = 'h264'
      try {
        const { stdout } = await execAsync(`ffprobe -v error -select_streams v:0 -show_entries stream=codec_name -of default=noprint_wrappers=1:nokey=1 "${rawPath}"`)
        if (stdout) codec = stdout.trim().toLowerCase()
      } catch (_) {}

      const ffmpegCmd = (codec === 'h264' || codec === 'h264(high)')
        ? `ffmpeg -i "${rawPath}" -c:v copy -c:a aac -b:a 128k -movflags +faststart -y "${finalPath}"`
        : `ffmpeg -i "${rawPath}" -c:v libx264 -preset ultrafast -crf 26 -pix_fmt yuv420p -vf "scale=trunc(iw/2)*2:trunc(ih/2)*2" -c:a aac -b:a 128k -movflags +faststart -y "${finalPath}"`

      await execAsync(ffmpegCmd, { timeout: 60000 })
      if (fs.existsSync(rawPath)) fs.unlinkSync(rawPath)
      if (fs.existsSync(finalPath)) {
        await conn.sendFile(m.chat, finalPath, 'ig.mp4', `✅ *Instagram (HD)*`, m, null, fwc)
        fs.unlinkSync(finalPath)
        success = true
      }
    }
  } catch (ee) {
    console.error('❌ [IGDL] yt-dlp falhou:', ee.message)
    try { if (fs.existsSync(rawPath)) fs.unlinkSync(rawPath) } catch(e) {}
    try { if (fs.existsSync(finalPath)) fs.unlinkSync(finalPath) } catch(e) {}
    if (/isn't available to everyone|login required|confirm your age|age-restricted|private account/i.test(ee.message)) {
      m.react('❌')
      return m.reply('🔒 Este contenido de Instagram tiene restricción de privacidad o edad y no se puede descargar.')
    }
  }

  if (!success) {
    const fetch = (await import('node-fetch')).default
    const encodedUrl = encodeURIComponent(args[0])
    const apis = [
      { name: 'instavideosave', url: `https://www.instavideosave.net/api/instagram`, method: 'POST', body: JSON.stringify({ url: args[0] }), headers: { 'Content-Type': 'application/json' } },
    ]

    for (let api of apis) {
      try {
        let res = await fetch(api.url, { method: api.method, body: api.body, headers: api.headers, timeout: 15000 })
        let json = await res.json().catch(() => null)
        let url = json?.data?.[0]?.url || json?.data?.url || json?.url || json?.result?.[0]?.url
        if (url) {
          await conn.sendFile(m.chat, url, 'ig.mp4', `✅ *Instagram (${api.name})*`, m, null, fwc)
          success = true
          break
        }
      } catch (e) {
        console.error(`❌ [IGDL] API ${api.name} falhou:`, e.message)
      }
    }
  }

  if (!success) {
    m.react('❌')
    m.reply(`❎ Ningún motor pudo descargar este enlace de Instagram.\n\n💡 *Posibles causas:*\n▢ La publicación es privada\n▢ El enlace está roto\n▢ Instagram bloqueó la descarga\n\nInténtalo de nuevo más tarde.`)
  } else {
    m.react(done)
  }
}
handler.help = ['igdl <url>', 'instagram <url>']
handler.tags = ['dl']
handler.command = ['igdl', "instagramdl", "instagram"]
handler.diamond = true

export default handler
