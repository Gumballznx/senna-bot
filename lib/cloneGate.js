// Quem pode criar sub-bot (clone) e quando bloquear. Antes era só Premium; agora é livre para todos, desde que
// o dono tenha ligado "botclone" (e, no privado, desligado "antipv"). O dono nunca é barrado.
//
//  - botclone desligado → só o dono cria
//  - limite de clones ativos ao mesmo tempo (global.maxClones, padrão 10) → protege a memória da VPS
//  - uma pessoa só pode ter UM clone ativo por vez (o número que ela está vinculando)

export const DEFAULT_MAX_CLONES = 10

/**
 * @param {{botclone:boolean, isOwner:boolean, active:Array, number:(string|null), maxClones?:number, needsLimits?:boolean}} p
 * @returns {string|null} mensagem de erro, ou null se pode seguir
 */
export function cloneGateError({ botclone, isOwner, active = [], number = null, maxClones, needsLimits = true }) {
    if (isOwner) return null
    if (!botclone) {
        return `❌ *A criação de Sub-Bots (clones) está desativada no momento!*\n\nO dono do bot desativou este recurso.`
    }
    if (!needsLimits) return null
    const max = Number(maxClones) > 0 ? Number(maxClones) : DEFAULT_MAX_CLONES
    if (active.length >= max) {
        return `⏳ *Limite de sub-bots atingido* (${active.length}/${max} ativos).\n\nTente de novo mais tarde, quando alguém liberar uma vaga.`
    }
    const n = String(number || '').replace(/\D/g, '')
    if (n && active.some(c => String(c?.user?.id || '').split(':')[0] === n)) {
        return `⚠️ *Você já tem um sub-bot ativo* com o número ${n}.\n\nPara usá-lo de novo, é só mandar o comando dele. Se quiser refazer, desconecte o aparelho em *Aparelhos conectados* no WhatsApp.`
    }
    return null
}

// ───────────── antipv × clone ─────────────
// O "antipv" (sologp) faz o bot ignorar o privado de quem não é dono. Para o usuário poder criar o próprio clone
// SEM abrir o privado para todo o resto, os comandos de clone passam pelo antipv, mas SÓ enquanto o dono estiver
// com "botclone" ligado. Qualquer outra coisa no privado continua ignorada.

export const CLONE_COMMANDS = ['bebot', 'serbot', 'jadibot', 'botclone', 'clonebot', 'getcode', 'code']

/** O texto é um comando de clone (com o prefixo do bot)? Ex.: ".serbot", ".serbot senna_ABCDEF", ".getcode" */
export function isCloneCommandText(text, prefix) {
    const t = String(text || '').trim()
    if (!t) return false
    let rest
    if (prefix instanceof RegExp) {
        const mm = new RegExp(prefix.source, prefix.flags.replace(/[gy]/g, '')).exec(t)
        if (!mm || mm.index !== 0) return false
        rest = t.slice(mm[0].length)
    } else {
        const p = typeof prefix === 'string' && prefix ? prefix : '.'
        if (!t.startsWith(p)) return false
        rest = t.slice(p.length)
    }
    const cmd = rest.trim().split(/\s+/)[0]?.toLowerCase()
    return CLONE_COMMANDS.includes(cmd)
}

/** true = o antipv deve IGNORAR esta mensagem. */
export function antipvBlocks({ sologp, isGroup, isOwner, botclone, text, prefix }) {
    if (!sologp || isGroup || isOwner) return false
    if (botclone && isCloneCommandText(text, prefix)) return false
    return true
}
