// Quem pode criar sub-bot (clone) e quando bloquear. Antes era só Premium; agora é livre para todos, desde que
// o dono tenha ligado "botclone" (e, no privado, desligado "antipv"). O dono nunca é barrado.
//
//  - botclone desligado → só o dono cria
//  - não há limite geral de clones; só 1 clone ativo por pessoa
//  - uma pessoa só pode ter UM clone ativo por vez (o número que ela está vinculando)

/**
 * @param {{botclone:boolean, isOwner:boolean, active:Array, number:(string|null), needsLimits?:boolean}} p
 * @returns {string|null} mensagem de erro, ou null se pode seguir
 */
export function cloneGateError({ botclone, isOwner, active = [], number = null, needsLimits = true }) {
    if (isOwner) return null
    if (!botclone) {
        return `❌ *¡La creación de Sub-Bots (clones) está desactivada por el momento!*\n\nEl dueño del bot desactivó esta función.`
    }
    if (!needsLimits) return null
    const n = String(number || '').replace(/\D/g, '')
    if (n && active.some(c => String(c?.user?.id || '').split(':')[0] === n)) {
        return `⚠️ *Ya tienes un sub-bot activo* con el número ${n}.\n\nPara usarlo de nuevo, solo envía su comando. Si quieres rehacerlo, desconecta el dispositivo en *Dispositivos vinculados* de WhatsApp.`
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
