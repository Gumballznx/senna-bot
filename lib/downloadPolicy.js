// Regras de download do Senna: valem IGUAL para comando (.mega, .tiktok...) e para download automático (link no chat).
//   • Tamanho por arquivo: grátis 1000 MB · premium/dono 2000 MB (o WhatsApp aceita até 2 GB)
//   • Pasta inteira (.zip):  grátis 2 GB    · premium/dono 6 GB
//   • Diamantes: quem não é premium paga o custo do serviço (o mesmo do comando). Premium e dono não pagam.
//     A cobrança só acontece DEPOIS que o arquivo foi enviado com sucesso.
const MB = 1024 * 1024

export const FILE_LIMIT = { free: 1000 * MB, premium: 2000 * MB }
export const FOLDER_LIMIT = { free: 2048 * MB, premium: 6144 * MB }

// Custo em diamantes por serviço (igual ao handler.diamond do comando correspondente)
export const COSTS = {
    tiktok: 1, instagram: 1, facebook: 1, twitter: 1, twitch: 1,
    xvideos: 2, xnxx: 2,
    youtube: 1, pinterest: 1,
    mediafire: 1, 'mediafire-pasta': 1, github: 1,
    gdrive: 1, 'gdrive-pasta': 1, mega: 1, 'mega-pasta': 1, dropbox: 1, yandex: 1, pcloud: 1, npm: 1
}

// Serviços só para premium/dono (o menu os lista em PREMIUM). Vale para comando E download automático.
export const PREMIUM_ONLY = new Set(['mega', 'mega-pasta', 'gdrive', 'gdrive-pasta', 'mediafire', 'mediafire-pasta', 'xvideos', 'xnxx'])

export const mbText = b => `${Math.round(b / MB)} MB`

/** Regras de quem está pedindo o download. */
export function policyFor({ isOwner = false, isPrems = false } = {}) {
    const premium = !!(isOwner || isPrems)
    return {
        premium,
        limitBytes: premium ? FILE_LIMIT.premium : FILE_LIMIT.free,
        folderLimitBytes: premium ? FOLDER_LIMIT.premium : FOLDER_LIMIT.free,
        limitHint: premium ? '' : `\n💡 El límite gratis es de ${mbText(FILE_LIMIT.free)} por archivo; premium tiene ${mbText(FILE_LIMIT.premium)}.`
    }
}

export class TooBigError extends Error {
    constructor(sizeBytes, limitBytes, hint = '') {
        super(`Archivo de ${mbText(sizeBytes)} supera tu límite de ${mbText(limitBytes)} por archivo.${hint}`)
        this.name = 'TooBigError'
    }
}

/** Confere/cobra diamantes. Retorna { ok, cost, charge() } — chame charge() só depois do envio com sucesso. */
export function diamondGate(serviceId, user, policy) {
    if (PREMIUM_ONLY.has(serviceId) && !policy.premium) return { ok: false, premiumOnly: true, cost: 0, charge: () => 0 }
    const cost = policy.premium ? 0 : (COSTS[serviceId] || 0)
    if (cost && (user?.diamond || 0) < cost) return { ok: false, cost, charge: () => 0 }
    return { ok: true, cost, charge: () => { if (cost && user) user.diamond = (user.diamond || 0) - cost; return cost } }
}

export const noDiamondsText = (usedPrefix = '.') => `✳️ Tus diamantes se agotaron.\nUsa *${usedPrefix}buy* para comprar más (o hazte premium).`

// ───────────── Proteção do envio ─────────────
import fs from 'fs'

const sizeOf = f => {
    if (!f) return 0
    if (Buffer.isBuffer(f)) return f.length
    if (typeof f === 'string' && !/^(https?|data):/i.test(f)) { try { return fs.statSync(f).size } catch { return 0 } }
    if (typeof f === 'object' && typeof f.url === 'string') return sizeOf(f.url)
    return 0
}
const MEDIA_KEYS = ['document', 'video', 'image', 'audio', 'sticker']

/**
 * Devolve uma "cópia" do conn que:
 *   • recusa enviar arquivo (Buffer ou caminho em disco) acima do limite de quem pediu;
 *   • anota em `tracker.sent` quando uma mídia foi realmente enviada (para cobrar diamantes só nesse caso).
 * `conn.__limitBytes` também é lido por sendVideoSmart para recusar ANTES de converter o vídeo.
 */
export function guardConn(conn, policy, tracker) {
    const check = size => { if (size > policy.limitBytes) throw new TooBigError(size, policy.limitBytes, policy.limitHint) }
    const done = r => { tracker.sent = true; return r }
    // alvo vazio: o conn tem propriedades fixas (non-configurable) que o Proxy não deixa substituir
    return new Proxy({}, {
        has: (_, p) => p in conn,
        set: (_, p, v) => { conn[p] = v; return true },
        get(_, p) {
            const t = conn
            if (p === '__limitBytes') return policy.limitBytes
            const v = t[p]
            if (p === 'sendFile') return async (jid, file, ...rest) => { check(sizeOf(file)); return done(await t.sendFile(jid, file, ...rest)) }
            if (p === 'sendMessage') return async (jid, content, ...rest) => {
                const key = content && MEDIA_KEYS.find(k => content[k])
                if (key) check(sizeOf(content[key]))
                const r = await t.sendMessage(jid, content, ...rest)
                return key ? done(r) : r
            }
            return typeof v === 'function' ? v.bind(t) : v
        }
    })
}
