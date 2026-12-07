import fg from 'fg-senna'
import { downloadYT } from '../lib/ytHelper.js'
import { nsfwBlockedText } from '../lib/nsfwNotice.js'
import { sendVideoSmart } from '../lib/sendVideo.js'
import { policyFor, diamondGate, guardConn, noDiamondsText } from '../lib/downloadPolicy.js'
import { findCloudLink, cloudSend } from '../lib/cloud/cloudlinks.js'
import { senaIO } from '../lib/cloudio.js'
import fs from 'fs'
import path from 'path'
import { exec } from 'child_process'
import { promisify } from 'util'

const execAsync = promisify(exec)

// Regras de limite e diamantes iguais às dos comandos (lib/downloadPolicy.js).
// Cobra DEPOIS do envio e só de quem não é premium/dono.
export async function before(m, { conn, isOwner, isPrems }) {
    const policy = policyFor({ isOwner, isPrems })
    const tracker = { sent: false, gate: null }
    const handled = await autodl(m, { conn: guardConn(conn, policy, tracker), isOwner, policy, tracker })
    if (tracker.sent && tracker.gate) {
        const cost = tracker.gate.charge()
        if (cost) m.reply(`Usaste *${cost}* 💎`)
    }
    return handled
}

async function autodl(m, { conn, isOwner, policy, tracker }) {
    // _fakeReply.js só define global.fwc depois da 1ª mensagem; sem isso a 1ª após reiniciar dava "fwc is not defined"
    const fwc = global.fwc || { contextInfo: { isForwarded: false } }
    if (m.isBaileys || m.fromMe || !m.text) return false
    if (global.db?.data?.users?.[m.sender]?.banned) return false
    let chat = global.db.data.chats[m.chat]
    if (chat?.isBanned) return false
    const autodlAtivo = m.isGroup ? !!(chat && chat.autodl) : true
    if (!autodlAtivo) return false

    if (m.isGroup && !isOwner) {
        const botJid = conn.user?.jid || (conn.user?.id ? conn.decodeJid(conn.user.id) : '')
        let botSettings = global.db.data.settings?.[botJid] || {}
        if (botSettings.restrictgp) {
            const hasLicense = chat?.expired === -1 || (chat?.expired && chat.expired > Date.now())
            if (!hasLicense) return false
        }
    }

    let text = m.text

    if (global.prefix.test(text)) return false

    const tiktokRegex = /https?:\/\/(www\.|v[mt]\.|vt\.)?tiktok\.com\/[^\s]*|https?:\/\/(www\.)?tt\.site\/[^\s]*/i
    const facebookRegex = /https?:\/\/(www\.|web\.|m\.)?(facebook\.com|fb\.watch|fb\.com)\/[^\s]*/i
    const instagramRegex = /https?:\/\/(www\.)?instagram\.com\/(p|reel|tv|stories)\/[^\s]+|https?:\/\/instagr\.am\/[^\s]+/i
    const youtubeRegex = /https?:\/\/(www\.|m\.)?(youtube\.com|youtu\.be)\/[^\s]*/i
    const twitterRegex = /https?:\/\/(www\.)?(twitter\.com|x\.com)\/[^\s]+/i
    const pinterestRegex = /https?:\/\/([a-z]+\.)?(pinterest\.[a-z.]+\/pin|pin\.it)\/[^\s]*/i
    const twitchRegex = /https?:\/\/(www\.|clips\.|m\.)?twitch\.tv\/[^\s]+/i
    const xvideosRegex = /https?:\/\/(www\.)?(xvideos\.com|xvideos\d*\.com)\/[^\s]+/i
    const xnxxRegex = /https?:\/\/(www\.)?(xnxx\.com|xnxx\d*\.com)\/[^\s]+/i

    const checkNsfwAccess = () => {
        if (m.isGroup && !chat?.nsfw) {
            m.reply(nsfwBlockedText('.', 'Download de conteúdo adulto (+18)'))
            return false
        }
        let user = global.db.data.users[m.sender]
        if (!user?.registered) {
            m.reply(`🔞 ¡Las descargas +18 requieren registro de mayoría de edad!\n\nRegístrate usando:\n*.reg Nombre+Edad+Género*\n(Ejemplo: *.reg Carlos+20+M*)`)
            return false
        }
        if ((user.age || 0) < 18) {
            m.reply(`🔞 Acceso denegado: ¡Eres menor de 18 años!`)
            return false
        }
        return true
    }

    // Confere os diamantes do serviço antes de baixar; guarda a cobrança para depois do envio
    const gate = id => {
        const g = diamondGate(id, global.db.data.users[m.sender], policy)
        if (!g.ok) { if (!g.premiumOnly) m.reply(noDiamondsText()); return false }
        tracker.gate = g
        return true
    }

    let found = false

    if (tiktokRegex.test(text)) {
        if (!gate('tiktok')) return true
        let link = text.match(tiktokRegex)[0]
        if (/tt\.site/i.test(link)) {
            try {
                const resp = await fetch(link, { method: 'HEAD', redirect: 'follow' })
                if (resp?.url) link = resp.url
            } catch (e) {}
        }
        found = true
        m.react(rwait)
        try {
            let success = false

            try {
                let data = null
                for (let attempt = 1; attempt <= 3; attempt++) {
                    try {
                        data = await fg.tiktok(link)
                        if (data?.result?.play || data?.result?.images) break
                    } catch (e) {
                        console.error(`fg-senna TikTok attempt ${attempt} failed:`, e.message)
                    }
                    if (attempt < 3) {
                        await new Promise(resolve => setTimeout(resolve, 1200))
                    }
                }

                if (data && data.result && data.result.images) {
                    const images = data.result.images.slice(0, 5)
                    for (let img of images) {
                        await conn.sendFile(m.chat, img, 'tiktok.png', '', m, null, fwc)
                        await new Promise(resolve => setTimeout(resolve, 1200))
                    }
                    if (data.result.images.length > 5) {
                        await conn.reply(m.chat, `ℹ️ Mostrando 5 de ${data.result.images.length} fotos del carrusel para evitar flood.`, m)
                    }
                    success = true
                    m.react(done)
                } else if (data && data.result && data.result.play) {
                    await conn.sendFile(m.chat, data.result.play, 'tiktok.mp4', `✅ *Auto DL: TikTok*`, m, null, fwc)
                    success = true
                    m.react(done)
                }
            } catch (ee) {
                console.error('fg-senna TikTok failed:', ee.message)
            }

            if (!success) {
                const TEMP_DIR = path.join(process.cwd(), 'tmp')
                if (!fs.existsSync(TEMP_DIR)) fs.mkdirSync(TEMP_DIR, { recursive: true })
                const rawPath = path.join(TEMP_DIR, `tk_raw_${Date.now()}.mp4`)
                const finalPath = path.join(TEMP_DIR, `tk_${Date.now()}.mp4`)

                try {
                    await execAsync(`yt-dlp -f "bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best" --merge-output-format mp4 -o "${rawPath}" "${link}"`, { timeout: 120000 })
                    if (fs.existsSync(rawPath)) {
                        await execAsync(`ffmpeg -i "${rawPath}" -c:v copy -c:a aac -b:a 128k -movflags +faststart -y "${finalPath}"`, { timeout: 180000 })
                        if (fs.existsSync(rawPath)) fs.unlinkSync(rawPath)
                        if (fs.existsSync(finalPath)) {
                            await conn.sendFile(m.chat, finalPath, 'tiktok.mp4', `✅ *Auto DL: TikTok (HD)*`, m, null, fwc)
                            if (fs.existsSync(finalPath)) fs.unlinkSync(finalPath)
                            success = true
                            m.react(done)
                        }
                    }
                } catch (ee) {
                    console.error('yt-dlp TikTok failed')
                }
            }

            if (!success) throw new Error('No fue posible obtener el enlace del video de TikTok')
        } catch (e) {
            console.error('AutoDL TikTok Error:', e)
            m.react('❌')
            m.reply(`❎ Error al descargar TikTok: ${e.message}`)
        }
    }

    if (!found && instagramRegex.test(text)) {
        if (!gate('instagram')) return true
        // Remove parâmetros de rastreio (?dlrf=, ?igsh=, ?utm_...) que atrapalham alguns extratores
        let link = text.match(instagramRegex)[0].split('?')[0]
        found = true
        m.react(rwait)
        try {
            // Mesma API usada pelo fg.igdl, mas pegando TODOS os itens (carrossel); fg.igdl só devolve o 1º
            let data = null
            try {
                const axiosIg = (await import('axios')).default
                const { data: all } = await axiosIg.get(`https://backend1.tioo.eu.org/igdl?url=${encodeURIComponent(link)}`, { timeout: 12000 })
                if (Array.isArray(all) && all.length) data = { result: all.map(i => ({ url: i.url })) }
            } catch (e) { var igApiDown = true }
            // fg.igdl usa a mesma API; se ela caiu, não adianta esperar por ele
            if (!data && typeof igApiDown === 'undefined') data = await Promise.race([
                fg.igdl(link).catch(() => null),
                new Promise(resolve => setTimeout(() => resolve(null), 20000))
            ])
            let success = false

            let mediaList = []
            if (data?.result && Array.isArray(data.result) && data.result.length > 0) {
                mediaList = data.result.map(i => i.url || i.dl_url).filter(Boolean)
            } else if (data?.dl_url) {
                mediaList = [data.dl_url]
            } else if (data?.url) {
                mediaList = [data.url]
            }

            if (mediaList.length > 0) {
                const axios = (await import('axios')).default
                const sharp = (await import('sharp')).default
                const maxMedia = 5
                const mediaToSend = mediaList.slice(0, maxMedia)
                for (let mediaUrl of mediaToSend) {
                    try {
                        const res = await axios.get(mediaUrl, {
                            responseType: 'arraybuffer',
                            headers: { 'User-Agent': 'TelegramBot (like TwitterBot)' },
                            timeout: 20000
                        })
                        let buffer = Buffer.from(res.data)
                        const isVideo = mediaUrl.includes('.mp4') || (res.headers['content-type'] && res.headers['content-type'].includes('video')) || buffer.toString('utf8', 4, 12).includes('ftyp')
                        if (!isVideo) {
                            if (buffer.slice(0, 4).toString() === 'RIFF') {
                                try {
                                    buffer = await sharp(buffer).jpeg({ quality: 92 }).toBuffer()
                                } catch (_) {}
                            }
                            await conn.sendFile(m.chat, buffer, 'instagram.jpg', `✅ *Auto DL: Instagram*`, m, null, fwc)
                        } else {
                            await conn.sendFile(m.chat, buffer, 'instagram.mp4', `✅ *Auto DL: Instagram*`, m, null, fwc)
                        }
                        success = true
                        await new Promise(resolve => setTimeout(resolve, 1200))
                    } catch (dlErr) {
                        console.error('❌ [AutoDL IG] Erro ao baixar buffer:', dlErr.message)
                    }
                }
                if (mediaList.length > maxMedia && success) {
                    await conn.reply(m.chat, `ℹ️ Mostrando 5 de ${mediaList.length} archivos de este álbum para evitar flood.`, m)
                }
                if (success) {
                    m.react(done)
                    return
                }
            }

            if (!success) {
                const TEMP_DIR = path.join(process.cwd(), 'tmp')
                if (!fs.existsSync(TEMP_DIR)) fs.mkdirSync(TEMP_DIR, { recursive: true })
                const rawPath = path.join(TEMP_DIR, `ig_raw_${Date.now()}.mp4`)
                const finalPath = path.join(TEMP_DIR, `ig_${Date.now()}.mp4`)

                try {
                    let cookiesFlag = ''
                    const cookiesPath = path.join(process.cwd(), 'cookies.txt')
                    if (fs.existsSync(cookiesPath)) cookiesFlag = `--cookies "${cookiesPath}"`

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
                            await conn.sendFile(m.chat, finalPath, 'ig.mp4', `✅ *Auto DL: Instagram*`, m, null, fwc)
                            if (fs.existsSync(finalPath)) fs.unlinkSync(finalPath)
                            success = true
                        }
                    }
                } catch(e) {
                    console.error('❌ [AutoDL IG] yt-dlp falhou:', e.message)
                    try { if (fs.existsSync(rawPath)) fs.unlinkSync(rawPath) } catch(_) {}
                    try { if (fs.existsSync(finalPath)) fs.unlinkSync(finalPath) } catch(_) {}
                    if (/isn't available to everyone|login required|confirm your age|age-restricted|private account/i.test(e.message)) {
                        m.react('❌')
                        return m.reply('🔒 Este contenido de Instagram tiene restricción de privacidad o edad y no se puede descargar.')
                    }
                }
            }

            if (!success) {
                const fetch = (await import('node-fetch')).default;
                let url = data?.dl_url || (data?.result && data.result[0]?.url)

                if (!url) {
                    try {
                        let rz = await fetch(`https://api.ryzendesu.vip/api/downloader/igdl?url=${encodeURIComponent(link)}`, { timeout: 10000 }).then(v => v.json()).catch(() => null);
                        url = rz?.url || rz?.data?.url || rz?.result?.[0]?.url;
                    } catch(e) {}
                }

                if (!url) {
                    try {
                        let sp = await fetch(`https://api.siputzx.my.id/api/d/instagram?url=${encodeURIComponent(link)}`, { timeout: 10000 }).then(v => v.json()).catch(() => null);
                        url = sp?.data?.[0]?.url || sp?.data?.url;
                    } catch(e) {}
                }

                if (url) {
                    try {
                        await conn.sendFile(m.chat, url, 'ig.mp4', `✅ *Auto DL: Instagram*`, m, null, fwc)
                        success = true
                    } catch(e) {
                        console.error('❌ [AutoDL IG] Envio da API falhou:', e.message)
                    }
                }
            }

            if (!success) throw new Error('No fue posible obtener la URL de descarga en ningún motor.')
            m.react(done)
        } catch (e) {
            console.error('AutoDL Instagram Error:', e)
            m.react('❌')
            m.reply(`❎ Error al descargar Instagram: ${e.message}`)
        }
    }

    if (!found && facebookRegex.test(text)) {
        if (!gate('facebook')) return true
        let link = text.match(facebookRegex)[0]
        found = true
        m.react(rwait)
        const TEMP_DIR = path.join(process.cwd(), 'tmp')
        if (!fs.existsSync(TEMP_DIR)) fs.mkdirSync(TEMP_DIR, { recursive: true })
        const rawPath = path.join(TEMP_DIR, `fb_raw_${Date.now()}.mp4`)
        try {
            const { downloadFacebookToFile } = await import('../lib/facebook.js')
            await downloadFacebookToFile(link, rawPath)
            if (!fs.existsSync(rawPath)) throw new Error('Fallo al descargar el video de Facebook.')
            // h264 até 60 MB vai como vídeo; AV1 pequeno é convertido; o resto vai como documento na qualidade máxima
            await sendVideoSmart(conn, m.chat, rawPath, 'facebook.mp4', `✅ *Auto DL: Facebook*`, m)
            m.react(done)
        } catch (e) {
            console.error('AutoDL Facebook Error:', e)
            m.react('❌')
            m.reply(`❎ Error al descargar Facebook: verifica que el enlace sea público.`)
        } finally {
            if (fs.existsSync(rawPath)) try { fs.unlinkSync(rawPath) } catch (_) {}
        }
    }

    if (!found && twitterRegex.test(text)) {
        if (!checkNsfwAccess()) return true
        if (!gate('twitter')) return true
        let link = text.match(twitterRegex)[0]
        found = true
        m.react(rwait)
        try {
            let tweetIdMatch = link.match(/\/status\/(\d+)/);
            if (!tweetIdMatch) throw new Error('Enlace de Twitter inválido o sin ID de la publicación.');

            let id = tweetIdMatch[1];
            let directUrl = null;
            let success = false;
            const fetch = (await import('node-fetch')).default;

            const safeSend = async (file, fileName, cap, opts) => {
                for (let attempt = 1; attempt <= 3; attempt++) {
                    try {
                        await conn.sendFile(m.chat, file, fileName, cap, m, null, opts)
                        return true
                    } catch (err) {
                        console.error(`[Twitter AutoDL Send Attempt ${attempt}/3 failed]: ${err.message}`)
                        if (attempt === 3) throw err
                        await new Promise(res => setTimeout(res, 2500))
                    }
                }
                return false
            }

            try {
                let vx = await fetch(`https://api.vxtwitter.com/Twitter/status/${id}`).then(v => v.json());
                if (vx && vx.media_extended && vx.media_extended.length > 0) {
                    let videoMedia = vx.media_extended.find(xx => xx.type === 'video');
                    if (videoMedia) directUrl = videoMedia.url;
                } else if (vx && vx.mediaURLs && vx.mediaURLs.length > 0) {
                    directUrl = vx.mediaURLs[0];
                }
            } catch(e) { }

            if (!directUrl) {
                try {
                    let fx = await fetch(`https://api.fxtwitter.com/Twitter/status/${id}`).then(v => v.json());
                    let videoMedia = fx?.tweet?.media?.video;
                    if (videoMedia && videoMedia.url) { directUrl = videoMedia.url; }
                } catch(e) { }
            }

            if (directUrl) {
                try {
                    const axios = (await import('axios')).default
                    let headRes = await axios.head(directUrl, { timeout: 8000 }).catch(() => null)
                    if (headRes && headRes.status === 200) {
                        let contentLength = parseInt(headRes.headers['content-length'] || '0')
                        let isDoc = contentLength > 60 * 1024 * 1024
                        success = await safeSend(directUrl, 'twitter.mp4', `✅ *Auto DL: Twitter/X*`, isDoc ? { asDocument: true } : fwc)
                    }
                } catch(e) {
                    console.error('Enviar directUrl Twitter falhou:', e.message)
                }
            }

            if (!success) {
                try {
                    const { downloadCobalt } = await import('../lib/ytHelper.js')
                    let cobaltRes = await downloadCobalt(link)
                    if (cobaltRes) {
                        if (cobaltRes.isPicker) {
                            for (let url of cobaltRes.items) {
                                await safeSend(url, 'twitter.mp4', `✅ *Auto DL: Twitter/X (Cobalt)*`, fwc)
                            }
                            success = true;
                        } else if (fs.existsSync(cobaltRes.filePath)) {
                            let stats = fs.statSync(cobaltRes.filePath)
                            let isDoc = stats.size > 60 * 1024 * 1024
                            success = await safeSend(cobaltRes.filePath, cobaltRes.title || 'twitter.mp4', `✅ *Auto DL: Twitter/X (Cobalt)*`, isDoc ? { asDocument: true } : fwc)
                            if (fs.existsSync(cobaltRes.filePath)) fs.unlinkSync(cobaltRes.filePath)
                        }
                    }
                } catch(e) { }
            }

            if (!success) {
                const TEMP_DIR = path.join(process.cwd(), 'tmp')
                if (!fs.existsSync(TEMP_DIR)) fs.mkdirSync(TEMP_DIR, { recursive: true })
                const rawPath = path.join(TEMP_DIR, `tw_raw_${Date.now()}.mp4`)
                const finalPath = path.join(TEMP_DIR, `tw_${Date.now()}.mp4`)

                try {
                    await execAsync(`yt-dlp -f "bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best" --merge-output-format mp4 -o "${rawPath}" "${link}"`, { timeout: 180000 })
                    if (fs.existsSync(rawPath)) {
                        await execAsync(`ffmpeg -i "${rawPath}" -c:v copy -c:a aac -b:a 128k -movflags +faststart -y "${finalPath}"`, { timeout: 300000 })
                        if (fs.existsSync(rawPath)) fs.unlinkSync(rawPath)
                        if (fs.existsSync(finalPath)) {
                            let stats = fs.statSync(finalPath)
                            let isDoc = stats.size > 60 * 1024 * 1024
                            success = await safeSend(finalPath, 'twitter.mp4', `✅ *Auto DL: Twitter/X (HD)*`, isDoc ? { asDocument: true } : fwc)
                            if (fs.existsSync(finalPath)) fs.unlinkSync(finalPath)
                        }
                    }
                } catch (ee) {
                    console.error('yt-dlp Twitter local failed:', ee.message)
                    if (fs.existsSync(rawPath)) fs.unlinkSync(rawPath)
                    if (fs.existsSync(finalPath)) fs.unlinkSync(finalPath)
                }
            }

            if (!success) throw new Error('Todas las conexiones nativas de Twitter fallaron.');
            m.react(done)
        } catch (e) {
            console.error('AutoDL Twitter Error:', e)
            m.react('❌')
            m.reply(`❎ Error al procesar Twitter vía Auto DL.`)
        }
    }

    // Google Drive, MEGA, MediaFire, Dropbox, Yandex Disk, pCloud, GitHub e npm (arquivo ou pasta)
    if (!found) {
        const hit = findCloudLink(text)
        if (hit) {
            found = true
            if (!gate(hit.id)) return true
            m.react(rwait)
            try {
                await cloudSend(senaIO(conn, m, policy, tracker), hit)
                m.react(done)
            } catch (e) {
                console.error(`AutoDL ${hit.label} Error:`, e)
                m.react('❌')
                m.reply(`❎ Error al descargar de ${hit.label}: ${e.message}${/l[ií]mite/i.test(e.message) ? policy.limitHint : ''}`)
            }
        }
    }

    if (!found && youtubeRegex.test(text)) {
        if (!gate('youtube')) return true
        let link = text.match(youtubeRegex)[0]
        found = true
        m.react(rwait)
        try {
            let { filePath, size, title } = await downloadYT(link, 'video')
            if (fs.existsSync(filePath)) {

                if (size > 2000 * 1024 * 1024) {
                    fs.unlinkSync(filePath)
                    return m.reply('✳️ El archivo superó el límite de 2GB de WhatsApp.')
                }

                await sendVideoSmart(conn, m.chat, filePath, `${title || 'video'}.mp4`, `✅ *Auto DL: YouTube*`, m)

                if (fs.existsSync(filePath)) fs.unlinkSync(filePath)
                m.react(done)
            }
        } catch (e) {
            console.error('AutoDL YouTube Error:', e)
            m.react('❌')

            if (e.message.includes('upload')) {
                m.reply(`❎ Error de transmisión: el archivo es muy grande o se cayó la conexión con WhatsApp. Inténtalo de nuevo.`)
            } else {
                m.reply(`❎ Error al descargar YouTube: ${e.message}`)
            }
        }
    }

    if (!found && pinterestRegex.test(text)) {
        if (!gate('pinterest')) return true
        let link = text.match(pinterestRegex)[0]
        found = true
        m.react(rwait)
        try {
            const { pinterestDownload } = await import('../lib/pinterest.js')
            const res = await pinterestDownload(link)
            if (res.type === 'video') {
                await conn.sendFile(m.chat, res.url, 'pinterest.mp4', `✅ *Auto DL: Pinterest*`, m, null, fwc)
            } else {
                for (let url of (res.urls || []).slice(0, 5)) {
                    await conn.sendFile(m.chat, url, 'pinterest.jpg', `✅ *Auto DL: Pinterest*`, m, null, fwc)
                    await new Promise(r => setTimeout(r, 1200))
                }
            }
            m.react(done)
        } catch (e) {
            console.error('AutoDL Pinterest Error:', e)
            m.react('❌')
            m.reply(`❎ Error al descargar Pinterest: ${e.message}`)
        }
    }

    if (!found && twitchRegex.test(text)) {
        if (!gate('twitch')) return true
        let link = text.match(twitchRegex)[0]
        found = true
        m.react(rwait)
        const TEMP_DIR = path.join(process.cwd(), 'tmp')
        if (!fs.existsSync(TEMP_DIR)) fs.mkdirSync(TEMP_DIR, { recursive: true })
        const rawPath = path.join(TEMP_DIR, `twitch_raw_${Date.now()}.mp4`)
        try {
            let success = false
            try {
                const { downloadCobalt } = await import('../lib/ytHelper.js')
                const cobaltRes = await downloadCobalt(link)
                if (cobaltRes?.filePath && fs.existsSync(cobaltRes.filePath)) {
                    await sendVideoSmart(conn, m.chat, cobaltRes.filePath, cobaltRes.title || 'twitch.mp4', `✅ *Auto DL: Twitch*`, m)
                    if (fs.existsSync(cobaltRes.filePath)) try { fs.unlinkSync(cobaltRes.filePath) } catch (_) {}
                    success = true
                }
            } catch (errCobalt) {
                console.warn('[AutoDL Twitch] Cobalt falhou, tentando yt-dlp:', errCobalt.message)
            }

            if (!success) {
                await execAsync(`yt-dlp -f "bestvideo[height<=1080]+bestaudio/best[height<=1080]/best" --merge-output-format mp4 -o "${rawPath}" "${link}"`, { timeout: 180000 })
                if (fs.existsSync(rawPath)) {
                    await sendVideoSmart(conn, m.chat, rawPath, 'twitch.mp4', `✅ *Auto DL: Twitch*`, m)
                    success = true
                }
            }

            if (!success) throw new Error('Fallo al descargar el contenido de Twitch.')
            m.react(done)
        } catch (e) {
            console.error('AutoDL Twitch Error:', e.message)
            m.react('❌')
            m.reply(`❎ Error al descargar Twitch: ${e.message}`)
        } finally {
            if (fs.existsSync(rawPath)) try { fs.unlinkSync(rawPath) } catch (_) {}
        }
    }

    if (!found && xvideosRegex.test(text)) {
        if (!checkNsfwAccess()) return true
        if (!gate('xvideos')) return true
        let link = text.match(xvideosRegex)[0]
        found = true
        m.react(rwait)
        try {
            let videoUrl = null
            let title = 'Xvideos'
            let xv = await fg.xvideos(link).catch(() => null)
            if (xv?.url_dl) {
                videoUrl = xv.url_dl
                title = xv.title || title
            }
            if (!videoUrl) {
                const axios = (await import('axios')).default
                const cheerio = await import('cheerio')
                const res = await axios.get(link, {
                    headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
                    timeout: 15000
                }).catch(() => null)
                if (res?.data) {
                    const $ = cheerio.load(res.data)
                    videoUrl = $('#html5video_base a').attr('href') || $('#html5video_base div a').attr('href') || res.data.match(/html5video\.setVideoUrlHigh\('([^']+)'\)/)?.[1] || res.data.match(/html5video\.setVideoUrlLow\('([^']+)'\)/)?.[1]
                    title = $('meta[property="og:title"]').attr('content') || title
                }
            }
            if (!videoUrl) {
                const TEMP_DIR = path.join(process.cwd(), 'tmp')
                if (!fs.existsSync(TEMP_DIR)) fs.mkdirSync(TEMP_DIR, { recursive: true })
                const finalPath = path.join(TEMP_DIR, `xv_${Date.now()}.mp4`)
                await execAsync(`yt-dlp -f "best[ext=mp4]/best" -o "${finalPath}" "${link}"`, { timeout: 120000 })
                if (fs.existsSync(finalPath)) {
                    await conn.sendFile(m.chat, finalPath, 'xvideos.mp4', `✅ *Auto DL: Xvideos*\n\n📌 *Título:* ${title}`, m, false, { asDocument: chat?.useDocument })
                    if (fs.existsSync(finalPath)) fs.unlinkSync(finalPath)
                    m.react(done)
                    return true
                }
            }
            if (!videoUrl) throw new Error('Fallo al extraer el video de Xvideos.')
            await conn.sendFile(m.chat, videoUrl, (title || 'xvideos') + '.mp4', `✅ *Auto DL: Xvideos*\n\n📌 *Título:* ${title}`, m, false, { asDocument: chat?.useDocument })
            m.react(done)
        } catch (e) {
            console.error('AutoDL Xvideos Error:', e.message)
            m.react('❌')
            m.reply(`❎ Error al descargar Xvideos: ${e.message}`)
        }
    }

    if (!found && xnxxRegex.test(text)) {
        if (!checkNsfwAccess()) return true
        if (!gate('xnxx')) return true
        let link = text.match(xnxxRegex)[0]
        found = true
        m.react(rwait)
        try {
            let videoUrl = null
            let title = 'XNXX'
            let xn = await fg.xnxx(link).catch(() => null)
            if (xn?.url_dl) {
                videoUrl = xn.url_dl
                title = xn.title || title
            }
            if (!videoUrl) {
                const axios = (await import('axios')).default
                const cheerio = await import('cheerio')
                const res = await axios.get(link, {
                    headers: { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X)' },
                    timeout: 15000
                }).catch(() => null)
                if (res?.data) {
                    const $ = cheerio.load(res.data)
                    videoUrl = $('#html5video_base a').attr('href') || $('#html5video_base div a').attr('href') || res.data.match(/html5video\.setVideoUrlHigh\('([^']+)'\)/)?.[1]
                    title = $('meta[property="og:title"]').attr('content') || title
                }
            }
            if (!videoUrl) {
                const TEMP_DIR = path.join(process.cwd(), 'tmp')
                if (!fs.existsSync(TEMP_DIR)) fs.mkdirSync(TEMP_DIR, { recursive: true })
                const finalPath = path.join(TEMP_DIR, `xn_${Date.now()}.mp4`)
                await execAsync(`yt-dlp -f "best[ext=mp4]/best" -o "${finalPath}" "${link}"`, { timeout: 120000 })
                if (fs.existsSync(finalPath)) {
                    await conn.sendFile(m.chat, finalPath, 'xnxx.mp4', `✅ *Auto DL: XNXX*\n\n📌 *Título:* ${title}`, m, false, { asDocument: chat?.useDocument })
                    if (fs.existsSync(finalPath)) fs.unlinkSync(finalPath)
                    m.react(done)
                    return true
                }
            }
            if (!videoUrl) throw new Error('Fallo al extraer el video de XNXX.')
            await conn.sendFile(m.chat, videoUrl, (title || 'xnxx') + '.mp4', `✅ *Auto DL: XNXX*\n\n📌 *Título:* ${title}`, m, false, { asDocument: chat?.useDocument })
            m.react(done)
        } catch (e) {
            console.error('AutoDL XNXX Error:', e.message)
            m.react('❌')
            m.reply(`❎ Error al descargar XNXX: ${e.message}`)
        }
    }

    return found
}
