import { downloadContentFromMessage } from '@whiskeysockets/baileys'
import { diamondCheck, diamondCharge } from '../lib/diamondCharge.js'
import {
  patchAudioStickerProto,
  buildStickerWebp,
  buildStickerAudioOgg,
  prepareVideoStickerAssets,
  sendAudioSticker,
  setPendingAudioSticker,
  getPendingAudioSticker,
  clearPendingAudioSticker,
  parseStickerAudioArgs,
  extractMediaTarget
} from '../lib/stickerAudio.js'

patchAudioStickerProto()

function formatUsage(usedPrefix, command, pending) {
  let pendingInfo = ''
  if (pending?.type === 'sticker') {
    pendingInfo = `\n\n📌 *¡Ya tienes un sticker guardado!* Ahora responde a un *audio* con *${usedPrefix + command}*.`
  } else if (pending?.type === 'audio') {
    pendingInfo = `\n\n📌 *¡Ya tienes un audio guardado!* Ahora envía o responde a un *sticker, imagen o video* con *${usedPrefix + command}*.`
  }

  return `🔊 *Sticker con Audio*\n\nCómo usar *${usedPrefix + command}*:\n` +
    `• *Video directo (1 paso):* responde a un video con sonido usando *${usedPrefix + command}*\n` +
    `• *Sticker/Imagen + Audio (2 pasos):*\n` +
    `  1. Responde a un sticker o imagen con *${usedPrefix + command}*\n` +
    `  2. Responde a un audio (hasta 10s) con *${usedPrefix + command}*\n` +
    `• *Fragmento específico:* *${usedPrefix + command} 0:10* ou *${usedPrefix + command} 0:05 0:15*\n` +
    `• *Pack personalizado:* *${usedPrefix + command} Pack|Autor*\n` +
    `• *Limpiar selección:* *${usedPrefix + command} limpiar*` +
    pendingInfo
}

async function downloadTargetBuffer(conn, m, target) {
  const q = m.quoted ? m.quoted : m
  let buf = await Promise.resolve(typeof q.download === 'function' ? q.download() : null).catch(() => null)
  if (Buffer.isBuffer(buf) && buf.length > 0) return buf

  if (target?.media?.mediaKey && target.media.mediaKey.length) {
    const stream = await downloadContentFromMessage(target.media, target.mediaType)
    const chunks = []
    for await (const chunk of stream) chunks.push(chunk)
    const out = Buffer.concat(chunks)
    if (out.length > 0) return out
  }

  if (m.quoted) {
    const qid = m.quoted.id || m.msg?.contextInfo?.stanzaId
    const raw = qid ? await conn.loadMessage?.(m.chat, qid) : null
    if (raw?.message) {
      const origTarget = extractMediaTarget(raw.message)
      if (origTarget?.media?.mediaKey && origTarget.media.mediaKey.length) {
        const stream = await downloadContentFromMessage(origTarget.media, origTarget.mediaType)
        const chunks = []
        for await (const chunk of stream) chunks.push(chunk)
        const out = Buffer.concat(chunks)
        if (out.length > 0) return out
      }
    }
  }

  return null
}

let handler = async (m, { conn, text, usedPrefix, command, isPrems, isOwner }) => {
  const userId = m.sender
  const chatId = m.chat
  const parsed = parseStickerAudioArgs(text, global.packname, global.author)

  if (parsed.action === 'clear') {
    const cleared = clearPendingAudioSticker(chatId, userId)
    return m.reply(cleared
      ? '🗑️ Archivo guardado eliminado con éxito.'
      : 'ℹ️ No tenías ningún archivo pendiente para sticker con audio.')
  }

  const pending = getPendingAudioSticker(chatId, userId)
  if (parsed.action === 'help') {
    return m.reply(formatUsage(usedPrefix, command, pending))
  }

  const rawQuoted = m.msg?.contextInfo?.quotedMessage || m.quoted?.vM?.message || null
  const target = (rawQuoted ? extractMediaTarget(rawQuoted) : null) || extractMediaTarget(m.message)

  if (!target) {
    return m.reply(formatUsage(usedPrefix, command, pending))
  }

  const isViewOnce = Boolean(
    rawQuoted?.viewOnceMessage || rawQuoted?.viewOnceMessageV2 || rawQuoted?.viewOnceMessageV2Extension ||
    m.quoted?.viewOnce || m.quoted?.msg?.viewOnce
  )

  diamondCheck(m, { isPrems, isOwner, usedPrefix })
  const buffer = await downloadTargetBuffer(conn, m, target)
  if (!buffer || buffer.length === 0) {
    if (isViewOnce) {
      throw `⚠️ Ese es un archivo de *visualización única* y WhatsApp no entregó su contenido al bot.\n\nPide que lo reenvíen normalmente y usa *${usedPrefix + command}*.`
    }
    throw `❌ No pude descargar el archivo. Responde a un sticker, imagen, video o audio con *${usedPrefix + command}*.`
  }

  if (typeof m.react === 'function') m.react('⏳')

  try {
    if (target.kind === 'video') {
      if (pending?.type === 'audio') {
        const { webpData } = await prepareVideoStickerAssets(buffer, {
          packname: parsed.packname,
          author: parsed.author,
          startSeconds: parsed.startSeconds,
          maxVideoSeconds: 10,
          extractAudio: false
        })
        await sendAudioSticker(conn, chatId, {
          preConvertedWebp: webpData,
          preConvertedAudio: pending.data,
          quoted: m
        })
        clearPendingAudioSticker(chatId, userId)
        diamondCharge(m, { isPrems, isOwner }, 1)
        if (typeof m.react === 'function') m.react('✅')
        return
      }

      const assets = await prepareVideoStickerAssets(buffer, {
        packname: parsed.packname,
        author: parsed.author,
        startSeconds: parsed.startSeconds,
        endSeconds: parsed.endSeconds,
        maxVideoSeconds: 10,
        maxAudioSeconds: 10,
        extractAudio: true
      })

      if (assets.hasAudio) {
        await sendAudioSticker(conn, chatId, {
          preConvertedWebp: assets.webpData,
          preConvertedAudio: assets.audioData,
          quoted: m
        })
        if (typeof m.react === 'function') m.react('✅')
        return
      }

      setPendingAudioSticker(chatId, userId, { type: 'sticker', data: assets.webpData })
      if (typeof m.react === 'function') m.react('🎵')
      return m.reply(`✅ ¡Video convertido a sticker (sin audio detectado)!\n\nAhora responde a un *audio* (hasta 10s) con *${usedPrefix + command}* para finalizar.`)
    }

    if (target.kind === 'sticker' || target.kind === 'image') {
      const webpData = await buildStickerWebp(buffer, {
        isVideo: false,
        packname: parsed.packname,
        author: parsed.author
      })

      if (pending?.type === 'audio') {
        await sendAudioSticker(conn, chatId, {
          preConvertedWebp: webpData,
          preConvertedAudio: pending.data,
          quoted: m
        })
        clearPendingAudioSticker(chatId, userId)
        diamondCharge(m, { isPrems, isOwner }, 1)
        if (typeof m.react === 'function') m.react('✅')
        return
      }

      setPendingAudioSticker(chatId, userId, { type: 'sticker', data: webpData })
      if (typeof m.react === 'function') m.react('🎵')
      return m.reply(`✅ ${target.kind === 'sticker' ? 'Sticker' : 'Imagen'} guardado(a)!\n\nAhora responde a un *audio* (hasta 10s) con *${usedPrefix + command}* para crear tu sticker con audio.`)
    }

    if (target.kind === 'audio') {
      const audioData = await buildStickerAudioOgg(buffer, {
        startSeconds: parsed.startSeconds,
        endSeconds: parsed.endSeconds,
        maxSeconds: 10
      })

      if (pending?.type === 'sticker') {
        await sendAudioSticker(conn, chatId, {
          preConvertedWebp: pending.data,
          preConvertedAudio: audioData,
          quoted: m
        })
        clearPendingAudioSticker(chatId, userId)
        diamondCharge(m, { isPrems, isOwner }, 1)
        if (typeof m.react === 'function') m.react('✅')
        return
      }

      setPendingAudioSticker(chatId, userId, { type: 'audio', data: audioData })
      if (typeof m.react === 'function') m.react('🖼️')
      return m.reply(`✅ ¡Audio guardado (${audioData.seconds}s)!\n\nAhora envía o responde a un *sticker, imagen o video* con *${usedPrefix + command}* para generar tu sticker con audio.`)
    }
  } catch (err) {
    if (typeof m.react === 'function') m.react('❌')
    if (err?.message === 'NO_AUDIO_STREAM') {
      return m.reply('❌ Ese archivo no contiene ninguna pista de audio válida.')
    }
    if (err?.message === 'START_AFTER_END') {
      return m.reply('❌ El tiempo inicial indicado es mayor que la duración del audio.')
    }
    console.error('[STICKER-AUDIO]', err)
    return m.reply('❌ Ocurrió un error al generar el sticker con audio. Inténtalo de nuevo.')
  }
}

handler.help = ['figaudio', 'stickeraudio', 'saudio']
handler.tags = ['sticker']
handler.command = ['figaudio', 'stickeraudio', 'saudio']

handler.menuDiamond = true // só para o menu mostrar (ⓓ); a cobrança é feita por lib/diamondCharge.js

export default handler
