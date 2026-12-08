function parseDuration(str) {
    let lower = str.toLowerCase().trim()
    if (lower === 'permanente' || lower === 'perm' || lower === 'infinito' || lower === 'inf') {
        return -1
    }
    const match = lower.match(/^(\d+)([smhda])$/)
    if (!match) return null
    const value = parseInt(match[1])
    const unit = match[2]
    switch (unit) {
        case 's': return value * 1000
        case 'm': return value * 60 * 1000
        case 'h': return value * 60 * 60 * 1000
        case 'd': return value * 24 * 60 * 60 * 1000
        case 'a': return value * 365 * 24 * 60 * 60 * 1000
        default: return null
    }
}

function formatDuration(ms) {
    if (ms === -1) return 'Permanente'
    let seconds = Math.floor((ms / 1000) % 60)
    let minutes = Math.floor((ms / (1000 * 60)) % 60)
    let hours = Math.floor((ms / (1000 * 60 * 60)) % 24)
    let days = Math.floor((ms / (1000 * 60 * 60 * 24)) % 365)
    let years = Math.floor(ms / (1000 * 60 * 60 * 24 * 365))

    let parts = []
    if (years > 0) parts.push(`${years}a`)
    if (days > 0) parts.push(`${days}d`)
    if (hours > 0) parts.push(`${hours}h`)
    if (minutes > 0) parts.push(`${minutes}m`)
    if (seconds > 0) parts.push(`${seconds}s`)
    return parts.join(' ') || '0s'
}

function generateLicenseKey() {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
    const gen = (len) => {
        let res = ''
        for (let i = 0; i < len; i++) {
            res += chars.charAt(Math.floor(Math.random() * chars.length))
        }
        return res
    }
    return `SENNA-${gen(4)}-${gen(4)}-${gen(4)}`
}

let handler = async (m, { conn, args, text, usedPrefix, command, isOwner }) => {
    let chat = global.db.data.chats[m.chat]
    global.db.data.licenses = global.db.data.licenses || {}

    const groupOnlyCmds = ['aluguel', 'licenca', 'addaluguel', 'delaluguel', 'resgatar', 'ativarlicenca']
    if (groupOnlyCmds.includes(command) && !m.isGroup) {
        return m.reply(`⚠️ ¡Este comando solo puede usarse dentro de un grupo!`)
    }

    const botJid = conn.user?.jid || (conn.user?.id ? conn.decodeJid(conn.user.id) : '')
    const botSettings = global.db.data.settings[botJid] || {}
    const isRestrict = botSettings.restrictgp || false

    // Modo aluguel desligado: avisa isso primeiro e não manda o texto de licença (nem gasta o código no .resgatar)
    if (!isRestrict && ['aluguel', 'licenca', 'resgatar', 'ativarlicenca'].includes(command)) {
        return m.reply(`🔓 *El modo alquiler no está activo en este bot.*\n\nTodos los grupos usan el bot libremente, sin necesidad de licencia.${isOwner ? `\n\n_Para activarlo: *${usedPrefix}on aluguel*_` : ''}`)
    }

    if (command === 'aluguel' || command === 'licenca') {

        if (chat.expired === -1) {
            return m.reply(`🟢 *Estado de la licencia:* Permanente / Vitalicia\n📅 *Vencimiento:* Nunca expira\n⏳ *Tiempo restante:* Ilimitado`)
        }

        let remaining = (chat.expired || 0) - Date.now()
        if (chat.expired && chat.expired > 0 && remaining > 0) {
            let dateStr = new Date(chat.expired).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })
            let durationStr = formatDuration(remaining)
            return m.reply(`🟢 *Estado de la licencia:* Activa\n📅 *Vence el:* ${dateStr} (Brasilia)\n⏳ *Tiempo restante:* ${durationStr}`)
        }

        if (chat.expired && remaining <= 0 && chat.expired !== 0) {
            return m.reply(`🔴 *Estado de la licencia:* ¡Expirada!\n\n_Para renovar o activar una licencia, escribe:_\n*${usedPrefix}resgatar SENNA-XXXX-XXXX-XXXX*\n_O envía el código directamente en el grupo._`)
        }

        return m.reply(`ℹ️ *Estado de la licencia:* Este grupo no tiene licencia activa.\n📌 *Modo del bot:* ${isRestrict ? '🔒 Exige licencia (comandos restringidos)' : '🔓 Libre para todos los grupos'}\n\n_Para activar una licencia, usa:_\n*${usedPrefix}resgatar SENNA-XXXX-XXXX-XXXX*`)
    }

    if (command === 'resgatar' || command === 'ativarlicenca') {
        let code = (args[0] || '').trim().toUpperCase()
        if (!code) return m.reply(`✳️ *Cómo canjear:*\n${usedPrefix + command} SENNA-XXXX-XXXX-XXXX\n\n_O simplemente envía el código directamente en el grupo._`)
        if (!global.db.data.licenses[code]) {
            return m.reply(`❌ *¡Licencia inválida o ya utilizada!* Verifica que escribiste el código correctamente.`)
        }

        let license = global.db.data.licenses[code]
        let created = typeof license === 'object' ? license.created : Date.now()
        let duration = typeof license === 'object' ? license.duration : license

        if (Date.now() - created > 24 * 60 * 60 * 1000) {
            delete global.db.data.licenses[code]
            return m.reply(`🔴 *¡Licencia expirada!* Esta licencia fue generada hace más de 24 horas y no se usó a tiempo.`)
        }

        if (duration === -1) {
            chat.expired = -1
        } else {
            let currentExpired = chat.expired && chat.expired > Date.now() ? chat.expired : Date.now()
            if (chat.expired !== -1) {
                chat.expired = currentExpired + duration
            }
        }

        delete global.db.data.licenses[code]
        if (global.db && typeof global.db.write === 'function') {
            await global.db.write().catch(() => {})
        }

        let dateStr = chat.expired === -1 ? 'Nunca expira (Permanente)' : new Date(chat.expired).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })
        let durationStr = duration === -1 ? 'Permanente' : formatDuration(duration)

        return m.reply(`✅ *¡LICENCIA ACTIVADA CON ÉXITO!*\n\n🔑 *Código:* ${code}\n⏳ *Duración añadida:* ${durationStr}\n📅 *Nuevo vencimiento:* ${dateStr}\n\n¡El bot ahora está habilitado para este grupo!`)
    }

    if (command === 'addaluguel') {
        if (!isOwner) return global.dfail('owner', m, conn)
        if (!args[0]) return m.reply(`✳️ *Cómo usar:*\n${usedPrefix + command} <duración>\n\n*Ejemplos:*\n${usedPrefix + command} 30d\n${usedPrefix + command} permanente\n\n*Sufijos:* s, m, h, d, a o "permanente"`)

        let duration = parseDuration(args[0])
        if (duration === null) return m.reply(`❌ *¡Duración inválida!* Usa números seguidos de s, m, h, d, a o escribe "permanente".`)

        if (duration === -1) {
            chat.expired = -1
        } else {
            let currentExpired = chat.expired && chat.expired > Date.now() ? chat.expired : Date.now()
            if (chat.expired === -1) {

            } else {
                chat.expired = currentExpired + duration
            }
        }

        let dateStr = chat.expired === -1 ? 'Nunca expira' : new Date(chat.expired).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })
        let durationStr = duration === -1 ? 'permanente' : args[0]

        m.reply(`✅ *Aluguel adicionado/estendido com sucesso!*\n📅 *Novo vencimento:* ${dateStr}\n⏳ *Adicionado:* ${durationStr}`)
    }

    if (command === 'delaluguel') {
        if (!isOwner) return global.dfail('owner', m, conn)
        chat.expired = 0
        m.reply(`✅ *¡Alquiler eliminado de este grupo!*`)
    }

    if (command === 'gerarlicenca' || command === 'genkey') {
        if (!isOwner) return global.dfail('owner', m, conn)
        if (!args[0]) return m.reply(`✳️ *Cómo usar:*\n${usedPrefix + command} <duración>\n\n*Ejemplos:*\n${usedPrefix + command} 30d\n${usedPrefix + command} permanente`)

        let duration = parseDuration(args[0])
        if (duration === null) return m.reply(`❌ *¡Duración inválida!* Usa números seguidos de s, m, h, d, a o escribe "permanente".`)

        let key = generateLicenseKey()
        global.db.data.licenses[key] = {
            duration: duration,
            created: Date.now()
        }

        let durLabel = duration === -1 ? 'permanente' : args[0]
        m.reply(`🔑 *¡LICENCIA GENERADA CON ÉXITO!*\n\n*Código:* \`${key}\`\n*Duración:* ${durLabel}\n*Expira para canje:* en 24 horas\n\n_Envía este código en el grupo donde quieres activar el bot._`)
    }

    if (command === 'licencas' || command === 'listkeys') {
        if (!isOwner) return global.dfail('owner', m, conn)
        let keys = Object.keys(global.db.data.licenses)

        keys = keys.filter(key => {
            let lic = global.db.data.licenses[key]
            let created = typeof lic === 'object' ? lic.created : Date.now()
            if (Date.now() - created > 24 * 60 * 60 * 1000) {
                delete global.db.data.licenses[key]
                return false
            }
            return true
        })

        if (keys.length === 0) return m.reply(`ℹ️ No hay licencias generadas y válidas por el momento.`)

        let text = `🔑 *LICENCIAS DISPONIBLES:* (Total: ${keys.length})\n\n`
        keys.forEach((key, index) => {
            let lic = global.db.data.licenses[key]
            let dur = typeof lic === 'object' ? lic.duration : lic
            let created = typeof lic === 'object' ? lic.created : Date.now()
            let timeRemaining = Math.max(0, (24 * 60 * 60 * 1000) - (Date.now() - created))

            let durLabel = dur === -1 ? 'Permanente' : formatDuration(dur)
            text += `*${index + 1}.* \`${key}\` (${durLabel})\n`
            text += `   ⏳ *Expira para canje en:* ${formatDuration(timeRemaining)}\n\n`
        })
        m.reply(text.trim())
    }

    // (o alias ".grupos" é do main-support.js: dois plugins respondiam ao mesmo comando)
    if (command === 'listargrupos') {
        if (!isOwner) return global.dfail('owner', m, conn)

        // Antes listava TODOS os registros de grupo do banco (91, acumulados ao longo do tempo, inclusive de grupos onde o bot
        // já não está) e sem nome. Agora lista só os grupos em que o bot está AGORA, com o nome real. ".listargrupos todos"
        // mostra também os registros antigos do banco.
        const verTodos = ['todos', 'todo', 'banco', 'all'].includes(String(args?.[0] || '').toLowerCase())
        const estadoDe = (chat) => {
            let exp = chat?.expired
            if (exp === -1) return 'Permanente'
            if (!exp || exp === 0) return 'Sin alquiler'
            if (Date.now() > exp) return 'Expirado'
            return `Activo (Quedan ${formatDuration(exp - Date.now())})`
        }
        let vivos = null
        try { vivos = await conn.groupFetchAllParticipating() } catch (e) { console.log('[listargrupos] não consegui consultar o WhatsApp:', e?.message) }
        const noBanco = Object.keys(global.db.data.chats).filter(jid => jid.endsWith('@g.us'))

        if (!vivos) {
            // sem acesso ao WhatsApp: mostra o banco, avisando que pode estar desatualizado
            if (noBanco.length === 0) return m.reply(`ℹ️ No hay registros de grupos en la base de datos.`)
            let t = `⚠️ No pude consultar a WhatsApp; esta lista es de la *base de datos* y puede incluir grupos donde ya no estoy. (Total: ${noBanco.length})\n\n`
            noBanco.forEach((jid, i) => { t += `${i + 1}. \`${jid}\`${isRestrict ? `\n   *Estado:* ${estadoDe(global.db.data.chats[jid])}` : ""}\n\n` })
            return m.reply(t.trim())
        }

        // O "Estado" (Permanente / Sin alquiler...) só faz sentido com o MODO ALUGUEL ligado (".on aluguel"): é ele que bloqueia
        // o bot nos grupos sem licença. Com o modo desligado o bot funciona em todos os grupos, e mostrar "Sin alquiler"
        // só confunde. Também separa as COMUNIDADES (o contêiner e o grupo de avisos dela), que não são grupos de conversa.
        const linhaEstado = (jid) => isRestrict ? `\n   *Estado:* ${estadoDe(global.db.data.chats[jid])}` : ''
        const cabecalho = isRestrict
            ? `🔑 Modo alquiler: *activado*. Para desactivarlo: *${usedPrefix}off aluguel*\n\n`
            : `ℹ️ Modo alquiler: *desactivado* (el bot funciona en todos los grupos). Para activarlo: *${usedPrefix}on aluguel*\n\n`
        const ehComunidade = (g) => !!(g?.isCommunity || g?.isCommunityAnnounce)
        const tipoComunidade = (g) => g?.isCommunity ? 'Comunidad' : 'Anuncios de comunidad'

        const jidsVivos = Object.keys(vivos)
        const jidsGrupos = jidsVivos.filter(jid => !ehComunidade(vivos[jid]))
        const jidsComunidades = jidsVivos.filter(jid => ehComunidade(vivos[jid]))
        const antiguos = noBanco.filter(jid => !vivos[jid])
        if (!verTodos) {
            if (jidsGrupos.length === 0) return m.reply(`ℹ️ No estoy en ningún grupo.`)
            let t = `👥 *GRUPOS EN LOS QUE ESTOY AHORA:* (Total: ${jidsGrupos.length})\n${cabecalho}`
            jidsGrupos.forEach((jid, i) => {
                const g = vivos[jid]
                t += `${i + 1}. *Nombre:* ${g.subject || 'Sin nombre'}\n   *Miembros:* ${g.participants?.length ?? '?'}\n   *JID:* \`${jid}\`${linhaEstado(jid)}\n\n`
            })
            const notas = []
            if (jidsComunidades.length) notas.push(`${jidsComunidades.length} comunidad(es)/anuncios no se cuentan como grupos`)
            if (antiguos.length) notas.push(`${antiguos.length} registros antiguos en la base de datos (grupos donde ya no estoy)`)
            if (notas.length) t += `_${notas.join(' · ')}. Usa ${usedPrefix}listargrupos todos para verlos._`
            return m.reply(t.trim())
        }

        let t = `🗂️ *GRUPOS EN LA BASE DE DATOS:* (Total: ${noBanco.length} | Activos ahora: ${noBanco.length - antiguos.length})\n${cabecalho}`
        noBanco.forEach((jid, i) => {
            const g = vivos[jid]
            const nome = g ? `${g.subject || 'Sin nombre'}${ehComunidade(g) ? ` _(${tipoComunidade(g)})_` : ''}` : 'Ya no estoy'
            t += `${i + 1}. *Nombre:* ${nome}\n   *JID:* \`${jid}\`${linhaEstado(jid)}\n\n`
        })
        m.reply(t.trim())
    }
}

handler.help = ['aluguel', 'licenca', 'resgatar <código>', 'gerarlicenca <duración>', 'licencas', 'listargrupos']
handler.tags = ['owner', 'group']
handler.command = ['aluguel', 'licenca', 'addaluguel', 'delaluguel', 'gerarlicenca', 'genkey', 'licencas', 'listkeys', 'listargrupos', 'resgatar', 'ativarlicenca']

export default handler
