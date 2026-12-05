import { downloadContentFromMessage } from '@whiskeysockets/baileys'

const streamToBuffer = async stream => {
    const chunks = []
    for await (const c of stream) chunks.push(c)
    return Buffer.concat(chunks)
}

const unwrap = mm => mm?.viewOnceMessageV2?.message || mm?.viewOnceMessageV2Extension?.message || mm?.viewOnceMessage?.message || mm

/**
 * Baixa a mídia (foto/vídeo/áudio) da mensagem respondida, inclusive "visualização única".
 * Tenta, em ordem: download normal → chave da mídia na própria citação → mensagem ORIGINAL guardada pelo bot.
 * Retorna { buffer, type, caption } ou null.
 */
export async function downloadQuotedMedia(m, conn) {
    const q = m.quoted || m
    let buffer = null
    let type = null
    let caption = q.text || q.caption || ''

    // 1) download normal
    try { buffer = await q.download?.() } catch {}
    if (buffer?.length) return { buffer, type: guessType(q), caption }

    // 2) a citação traz a chave da mídia
    const direct = q.msg?.message?.imageMessage || q.msg?.message?.videoMessage || q.msg?.message?.audioMessage ||
        q.message?.imageMessage || q.message?.videoMessage || q.message?.audioMessage ||
        (q.msg && (q.msg.imageMessage || q.msg.videoMessage || q.msg.audioMessage)) || q.msg || q
    if (direct?.mediaKey?.length) {
        const mime = direct.mimetype || q.mimetype || q.mediaType || ''
        type = /image/.test(mime) ? 'image' : /video/.test(mime) ? 'video' : 'audio'
        try {
            buffer = await streamToBuffer(await downloadContentFromMessage(direct, type))
            if (buffer.length) return { buffer, type, caption: caption || direct.caption || '' }
        } catch (e) { console.error('[viewOnce] download pela citação falhou:', e?.message || e) }
    }

    // 3) busca a mensagem original guardada quando chegou ao bot (a citação de view once costuma vir sem a chave)
    if (m.quoted) {
        try {
            const qid = m.quoted.id || m.msg?.contextInfo?.stanzaId
            const raw = qid ? await conn.loadMessage?.(m.chat, qid) : null
            const inner = unwrap(raw?.message || {})
            const media = inner?.imageMessage || inner?.videoMessage || inner?.audioMessage
            if (media?.mediaKey?.length) {
                type = inner.videoMessage ? 'video' : inner.audioMessage ? 'audio' : 'image'
                buffer = await streamToBuffer(await downloadContentFromMessage(media, type))
                if (buffer.length) return { buffer, type, caption: caption || media.caption || '' }
            }
        } catch (e) { console.error('[viewOnce] busca da mensagem original falhou:', e?.message || e) }
    }
    // Diagnóstico: mostra no log o que o bot realmente recebeu (sem conteúdo, só os tipos)
    try {
        const qid = m.quoted?.id || m.msg?.contextInfo?.stanzaId
        const raw = qid ? await conn.loadMessage?.(m.chat, qid) : null
        console.log('[viewOnce] FALHOU', JSON.stringify({
            qMtype: q.mtype, qMsgKeys: Object.keys(q.msg || {}).slice(0, 12), temChave: !!direct?.mediaKey?.length,
            guardada: !!raw, guardadaKeys: Object.keys(raw?.message || {}), guardadaTipo: raw?.messageStubType ?? null
        }))
    } catch {}
    return null
}

const guessType = q => {
    const mime = q?.mimetype || q?.msg?.mimetype || q?.mediaType || ''
    return /image/.test(mime) ? 'image' : /video/.test(mime) ? 'video' : /audio/.test(mime) ? 'audio' : null
}
