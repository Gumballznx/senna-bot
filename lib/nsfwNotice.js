// Aviso padrão quando o +18 está desligado no grupo, com o link do grupo onde o +18 está liberado (se o dono configurou).
// O link vem de `.setgruponsfw` (guardado no banco) ou, se não houver, de global.fg_gpnsfw (config).
export function nsfwGroupLink() {
    const fromDb = global.db?.data?.nsfwGroupLink
    return String(fromDb || global.fg_gpnsfw || '').trim()
}

/** Texto de recusa. `what` descreve o que foi bloqueado (ex.: "Downloads de conteúdo adulto (+18)"). */
export function nsfwBlockedText(usedPrefix = '.', what = 'Conteúdo adulto (+18)') {
    const link = nsfwGroupLink()
    let t = `🚫 ${what} está desativado neste grupo.`
    if (link) t += `\n\n🔞 Use este grupo, onde o +18 está liberado:\n${link}`
    t += `\n\nSe você é administrador, ative aqui com:\n*${usedPrefix}on nsfw*`
    return t
}
