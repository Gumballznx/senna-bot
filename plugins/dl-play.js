import { policyFor } from '../lib/downloadPolicy.js'
import { diamondCheck, diamondCheckSoft, diamondChargeNotify } from '../lib/diamondCharge.js'
import { searchYouTube, downloadYT } from '../lib/ytHelper.js'
import { ytResolveSized, ytResolveBest } from '../lib/savetube.js'
import { sendVideoSmart, VIDEO_LIMIT } from '../lib/sendVideo.js'
import fs from 'fs'
import axios from 'axios'
import { exec } from 'child_process'
import { promisify } from 'util'

const execAsync = promisify(exec)

let confirmation = {}

let handler = async (m, { conn, args, text, usedPrefix, command, isOwner, isPrems }) => {
    if (!text) throw `✳️ Ejemplo\n${usedPrefix + command} Lil Peep`
    diamondCheck(m, { isPrems, isOwner, usedPrefix })

    let who = m.quoted ? m.quoted.sender : m.mentionedJid && m.mentionedJid[0] ? m.mentionedJid[0] : m.fromMe ? conn.user.jid : m.sender;
    let chat = global.db.data.chats[m.chat];

    m.react(rwait)
    let res = await searchYouTube(text)
    let vid = res.videos && res.videos[0]

    if (!vid) {
        m.react('❌')
        throw `❎ Video no encontrado`
    }

    let { title, thumbnail, url, timestamp, views, ago, seconds, videoId } = vid

    // Resolve os links já agora para mostrar o tamanho REAL (e reaproveitar no download)
    const withTimeout = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r(null), ms))])
    const [preAudio, preVideo] = await Promise.all([
        withTimeout(ytResolveSized(url, 'audio').catch(() => null), 25000),
        withTimeout(ytResolveBest(url, 'video').catch(() => null), 30000)
    ])
    const mb = b => (b / (1024 * 1024)).toFixed(1)
    let audioSize = preAudio?.size ? `${mb(preAudio.size)} MB` : `~${(seconds * 0.016).toFixed(1)} MB`
    let videoSize = preVideo?.size ? `${mb(preVideo.size)} MB (${preVideo.quality}p)${preVideo.size > VIDEO_LIMIT ? ' 📁 documento' : ''}` : `~${(seconds * 0.1).toFixed(1)} MB`

    m.react('🎧')

    let msg = `≡ *FG MUSIC*
┌──────────────
▢ 📌 *Titulo:* ${title}
▢ 📆 *Publicado:* ${ago}
▢ ⌚ *Duración:* ${timestamp}
▢ 👀 *Vistas:* ${views.toLocaleString()}
└──────────────

Responde con 1 o 2:
1 = MP3 (Audio)  ${audioSize} 🎵
2 = MP4 (Video)  ${videoSize} 🎬
`

    let thumbUrl = thumbnail || (videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : null)
    let sent = false

    if (thumbUrl) {
        try {
            const imgRes = await axios.get(thumbUrl, { responseType: 'arraybuffer', timeout: 7000 })
            if (imgRes.data && imgRes.data.length > 100) {
                await conn.sendMessage(m.chat, {
                    image: Buffer.from(imgRes.data),
                    caption: msg
                }, { quoted: m })
                sent = true
            }
        } catch (err) {
            console.warn('[play] Erro ao baixar thumbnail para envio:', err.message)
        }
    }

    if (!sent) {
        await m.reply(msg)
    }

    const senderId = m.sender
    const cleanSender = conn.decodeJid ? conn.decodeJid(m.sender) : m.sender.split('@')[0]
    const chatKey = `${m.chat}_${cleanSender}`

    const confData = {
        sender: m.sender,
        to: who,
        url: url,
        title: title,
        chat: chat,
        preAudio,
        preVideo,
        timeout: setTimeout(() => {
            delete confirmation[senderId];
            delete confirmation[cleanSender];
            delete confirmation[chatKey];
        }, 180000),
    };

    confirmation[senderId] = confData
    confirmation[cleanSender] = confData
    confirmation[chatKey] = confData
}

handler.help = ['play <canción>', 'playvid <video>']
handler.tags = ['dl']
handler.command = ['play','playvid']

handler.menuDiamond = true // só para o menu mostrar (ⓓ); a cobrança é feita por lib/diamondCharge.js

export default handler

handler.before = async (m, { conn, isOwner, isPrems, usedPrefix }) => {
    if (m.isBaileys) return;

    const senderId = m.sender
    const cleanSender = conn.decodeJid ? conn.decodeJid(m.sender) : m.sender?.split('@')[0]
    const chatKey = `${m.chat}_${cleanSender}`

    const conf = confirmation[senderId] || confirmation[cleanSender] || confirmation[chatKey]
    if (!conf) return;

    let { sender, timeout, url, chat, title, preAudio, preVideo } = conf;
    const answer = m.text ? m.text.trim().toLowerCase() : ''

    if (/^(1|mp3|audio|áudio)$/i.test(answer)) {
        clearTimeout(timeout);
        delete confirmation[senderId];
        delete confirmation[cleanSender];
        delete confirmation[chatKey];
        if (!diamondCheckSoft(m, { isPrems, isOwner, usedPrefix })) return
        m.react(rwait)
        try {
            let resDL = await downloadYT(url, 'audio', preAudio)
            let fileName = (resDL.title === 'audio_video' || resDL.title.includes('yt_')) ? (title || resDL.title) : resDL.title
            if (fs.existsSync(resDL.filePath)) {
                await conn.sendFile(m.chat, resDL.filePath, fileName + '.mp3', '', m, false, { mimetype: 'audio/mpeg', asDocument: chat?.useDocument })
                try {
                    if (fs.existsSync(resDL.filePath)) fs.unlinkSync(resDL.filePath)
                } catch(e) { console.error('Erro silencioso ao apagar audio:', e) }
                diamondChargeNotify(m, { isPrems, isOwner, usedPrefix })
                m.react(done)
            }
        } catch (e) {
            console.error('[play-audio] Erro:', e)
            m.react('❌')
            m.reply(`❎ Error al descargar el audio: ${e.message}`)
        }

    } else if (/^(2|mp4|video|vídeo)$/i.test(answer)) {
        clearTimeout(timeout);
        delete confirmation[senderId];
        delete confirmation[cleanSender];
        delete confirmation[chatKey];
        if (!diamondCheckSoft(m, { isPrems, isOwner, usedPrefix })) return
        m.react(rwait)
        try {
            let resDL = await downloadYT(url, 'video', preVideo)
            let fileName = (resDL.title === 'audio_video' || resDL.title.includes('yt_')) ? (title || resDL.title || 'video') : resDL.title
            if (fs.existsSync(resDL.filePath)) {
                const pol = policyFor({ isOwner, isPrems })
                let isLimit = pol.limitBytes < resDL.size
                if (isLimit) {
                    fs.unlinkSync(resDL.filePath)
                    return m.reply(`❎ Tamaño excedido: ${(resDL.size / (1024 * 1024)).toFixed(2)} MB (tu límite: ${Math.round(pol.limitBytes / 1048576)} MB).${pol.limitHint}`)
                }
                await sendVideoSmart(conn, m.chat, resDL.filePath, fileName + '.mp4', `≡ *FG YTDL*\n\n▢ *📌Titulo* : ${fileName}`, m)
                try {
                    if (fs.existsSync(resDL.filePath)) fs.unlinkSync(resDL.filePath)
                } catch(e) {}
                diamondChargeNotify(m, { isPrems, isOwner, usedPrefix })
                m.react(done)
            }
        } catch (e) {
            console.error('[play-video] Erro:', e)
            m.reply(`❎ Error al descargar el video: ${e.message}`)
        }
    }
}
