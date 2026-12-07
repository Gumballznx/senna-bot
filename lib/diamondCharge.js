// Cobrança de diamantes "por uso": confere ANTES e debita só DEPOIS de entregar com sucesso.
// Premium e dono não pagam. Funciona dentro de qualquer plugin (comando ou before).
import { noDiamondsText } from './downloadPolicy.js'

const isFree = ctx => !!(ctx?.isPrems || ctx?.isOwner)

/** Lança erro (texto) se o usuário não tem diamantes suficientes. */
export function diamondCheck(m, ctx, n = 1) {
    if (isFree(ctx)) return
    const u = global.db.data.users[m.sender]
    if ((u?.diamond || 0) < n) throw noDiamondsText(ctx?.usedPrefix || '.')
}

/** Marca o débito (o handler desconta no fim da mensagem). Só chame após o envio com sucesso. */
export function diamondCharge(m, ctx, n = 1) {
    if (isFree(ctx)) return 0
    m.diamond = (+m.diamond || 0) + n
    return n
}

/** Versão para plugin.before (resposta de botão/menu): confere e avisa; retorna false se sem saldo. */
export function diamondCheckSoft(m, ctx, n = 1) {
    try { diamondCheck(m, ctx, n); return true } catch (t) { m.reply(String(t)); return false }
}
export function diamondChargeNotify(m, ctx, n = 1) {
    if (diamondCharge(m, ctx, n)) m.reply(`Usaste *${n}* 💎`)
}
