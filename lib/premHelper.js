import { resolveUserJidAliases } from './banHelper.js'

// Premium do Senna: grava os MESMOS campos que o handler já lê (prem + premiumTime; -1 = vitalício; >0 = expira nessa data).
// O handler desliga sozinho o premium vencido.

const MIN = 60_000, HORA = 60 * MIN, DIA = 24 * HORA

/** '30d' | '12h' | '90m' | 'perm' → milissegundos, -1 (vitalício) ou null se não entendeu. */
export function parseDuration(txt) {
    const t = String(txt || '').trim().toLowerCase()
    if (!t) return null
    if (/^(perm|permanente|vitalicio|vitalício|forever|infinito|inf|lifetime)$/.test(t)) return -1
    const m = t.match(/^(\d{1,5})\s*(d|dia|dias|h|hora|horas|m|min|mins|minuto|minutos)$/)
    if (!m) return null
    const n = Number(m[1])
    if (!n) return null
    const u = m[2]
    return n * (u.startsWith('d') ? DIA : u.startsWith('h') ? HORA : MIN)
}

export function formatRemaining(premiumTime, now = Date.now()) {
    if (premiumTime === -1) return 'permanente'
    const left = premiumTime - now
    if (left <= 0) return 'expirado'
    const d = Math.floor(left / DIA), h = Math.floor((left % DIA) / HORA), m = Math.floor((left % HORA) / MIN)
    return d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${m}min` : `${m}min`
}

/** Premium ativo agora? (mesma regra do handler) */
export const isPremiumActive = (u, now = Date.now()) =>
    !!u?.prem && (u.premiumTime === -1 || !(u.premiumTime > 0) || u.premiumTime > now)

// chaves do banco que são a mesma pessoa (variações do identificador, inclusive antigas com ":aparelho")
async function userKeys(conn, rawJid, chatJid) {
    const targets = await resolveUserJidAliases(conn, rawJid, chatJid)
    const users = global.db.data.users
    const keys = new Set(targets)
    for (const k of Object.keys(users)) if (targets.has(k.replace(/:\d+@/, '@'))) keys.add(k)
    const displayJid = [...targets].find(j => j.endsWith('@s.whatsapp.net')) || String(rawJid).replace(/:\d+@/, '@')
    return { keys, displayJid }
}

/**
 * Dá premium. duration: milissegundos (soma ao que a pessoa ainda tem) ou -1 (vitalício).
 * Retorna { displayJid, premiumTime, wasPremium }.
 */
export async function addUserPremium(conn, rawJid, chatJid, duration, now = Date.now()) {
    const { keys, displayJid } = await userKeys(conn, rawJid, chatJid)
    const users = global.db.data.users
    const atuais = [...keys].map(k => users[k]).filter(u => isPremiumActive(u, now))
    const wasPremium = atuais.length > 0
    let premiumTime
    if (duration === -1 || atuais.some(u => u.premiumTime === -1 || !(u.premiumTime > 0))) {
        premiumTime = -1 // vitalício (ou já era vitalício: somar tempo não rebaixa)
    } else {
        const base = Math.max(now, ...atuais.map(u => u.premiumTime))
        premiumTime = base + duration
    }
    for (const k of keys) {
        if (typeof users[k] !== 'object' || users[k] === null) users[k] = {}
        users[k].prem = true
        users[k].premiumTime = premiumTime
    }
    return { displayJid, premiumTime, wasPremium }
}

/** Tira o premium. Retorna { displayJid, changed } (changed=false se a pessoa não era premium). */
export async function removeUserPremium(conn, rawJid, chatJid, now = Date.now()) {
    const { keys, displayJid } = await userKeys(conn, rawJid, chatJid)
    const users = global.db.data.users
    const wasPremium = [...keys].some(k => isPremiumActive(users[k], now))
    if (wasPremium) {
        for (const k of keys) {
            if (users[k] && users[k].prem) { users[k].prem = false; users[k].premiumTime = 0 }
        }
    }
    return { displayJid, changed: wasPremium }
}

/** Lista quem é premium agora (uma linha por número, sem repetir LID/número). */
export function listPremium(now = Date.now()) {
    const users = global.db.data.users || {}
    const seen = new Map()
    for (const [k, u] of Object.entries(users)) {
        if (!isPremiumActive(u, now)) continue
        const id = k.replace(/:\d+@/, '@')
        if (!seen.has(id) || (u.premiumTime === -1)) seen.set(id, u.premiumTime)
    }
    return [...seen.entries()].map(([id, premiumTime]) => ({ id, premiumTime }))
        .sort((a, b) => (a.premiumTime === -1 ? 1 : 0) - (b.premiumTime === -1 ? 1 : 0) || a.premiumTime - b.premiumTime)
}
