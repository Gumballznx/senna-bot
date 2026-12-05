// Sub-bot no mesmo grupo do bot principal = respostas duplicadas.
// Regra: enquanto o bot PRINCIPAL estiver conectado E dentro do grupo, os sub-bots ficam 100% mudos nesse grupo
// (nem o dono é atendido por eles). Se o principal cair (ou não estiver no grupo), o sub-bot responde normalmente.
// No privado o sub-bot sempre funciona, e em grupos onde só ele está também.

const cache = new Map() // grupo -> { inGroup, ts }
const TTL_IN = 5 * 60 * 1000
const TTL_OUT = 60 * 1000

export const mainIsOnline = main => {
    if (!main?.user) return false
    const ws = main.ws
    if (typeof ws?.isOpen === 'boolean') return ws.isOpen
    if (typeof ws?.socket?.readyState === 'number') return ws.socket.readyState === 1
    return true
}

async function mainInGroup(main, chat) {
    const hit = cache.get(chat)
    if (hit && Date.now() - hit.ts < (hit.inGroup ? TTL_IN : TTL_OUT)) return hit.inGroup
    let inGroup = false
    try {
        const meta = await main.getGroupMetadata(chat)
        const me = [main.user?.jid, main.user?.id, main.user?.lid].filter(Boolean).map(j => main.decodeJid(j))
        inGroup = (meta?.participants || []).some(u => me.includes(main.decodeJid(u.id || u.jid)))
    } catch { return false } // sem certeza: não cala o sub-bot
    cache.set(chat, { inGroup, ts: Date.now() })
    return inGroup
}

/** true = este sub-bot deve ignorar a mensagem (o principal já atende esse grupo). */
export async function subBotShouldStayQuiet(sub, chat, isGroup) {
    if (!isGroup || !sub?.isSubBot) return false
    const main = global.conn
    if (!main || main === sub || main.isSubBot || !mainIsOnline(main)) return false
    return mainInGroup(main, chat)
}

export const _clearCache = () => cache.clear()
