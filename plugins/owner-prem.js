import { addUserPremium, removeUserPremium, listPremium, parseDuration, formatRemaining } from '../lib/premHelper.js'

// Dono: dar, tirar e listar premium.
//   .addprem @pessoa 30d      .addprem 258879116693 12h      (respondendo a uma mensagem) .addprem perm
//   .delprem @pessoa          .listprem
// Tempo: 30d (dias) · 12h (horas) · 90m (minutos) · perm (vitalício). Sem tempo = 30d. Se a pessoa já é premium, o tempo SOMA.

const PADRAO = 30 * 24 * 60 * 60 * 1000

let handler = async (m, { conn, text, usedPrefix, command }) => {
    const cmd = command.toLowerCase()

    if (/^(listprem|premlist|listapremium|listavip)$/.test(cmd)) {
        const lista = listPremium()
        const fixos = (global.prems || []).map(v => String(Array.isArray(v) ? v[0] : v).replace(/\D/g, '')).filter(Boolean)
        if (!lista.length && !fixos.length) return m.reply('📋 Ninguém é premium no momento.')
        let out = `👑 *PREMIUM (${lista.length + fixos.length})*\n`
        lista.forEach((u, i) => { out += `\n${i + 1}. @${u.id.split('@')[0]} — ${formatRemaining(u.premiumTime)}` })
        fixos.forEach((n, i) => { out += `\n${lista.length + i + 1}. @${n} — permanente (lista fija de senna.config.js)` })
        return conn.reply(m.chat, out, m, { mentions: [...lista.map(u => u.id), ...fixos.map(n => n + '@s.whatsapp.net')] })
    }

    // separa o tempo (último pedaço que parece tempo) do resto
    const partes = (text || '').trim().split(/\s+/).filter(Boolean)
    let duracao = null
    const rest = []
    for (const p of partes) {
        const d = parseDuration(p)
        if (d !== null && duracao === null && !/^@/.test(p)) duracao = d
        else rest.push(p)
    }

    let user
    if (m.quoted) {
        user = m.quoted.sender
    } else if (m.mentionedJid && m.mentionedJid[0]) {
        user = m.mentionedJid[0]
    } else {
        const num = rest.map(p => p.replace(/\D/g, '')).find(n => n.length >= 8)
        if (num) user = num + '@s.whatsapp.net'
    }

    if (!user) {
        return m.reply(`✳️ Etiqueta a la persona, responde a un mensaje suyo o envía el número.\n\n📌 Ejemplos:\n*${usedPrefix}addprem* @persona 30d\n*${usedPrefix}addprem* 258879116693 12h\n*${usedPrefix}addprem* @persona perm\n*${usedPrefix}delprem* @persona\n*${usedPrefix}listprem*\n\n⏱️ Tiempo: 30d (días) · 12h (horas) · 90m (minutos) · perm (permanente)`)
    }

    if (/^(delprem|removeprem|rmprem|tirarprem|delpremium)$/.test(cmd)) {
        const { displayJid, changed } = await removeUserPremium(conn, user, m.isGroup ? m.chat : undefined)
        const n = displayJid.split('@')[0]
        if (!changed) return conn.reply(m.chat, `⚠️ NO ERA PREMIUM\n\n───────────\n@${n} no es premium, no se cambió nada.`, m, { mentions: [displayJid] })
        return conn.reply(m.chat, `✅ PREMIUM RETIRADO\n\n───────────\n@${n} ya no es premium.`, m, { mentions: [displayJid] })
    }

    // addprem
    const ms = duracao === null ? PADRAO : duracao
    const { displayJid, premiumTime, wasPremium } = await addUserPremium(conn, user, m.isGroup ? m.chat : undefined, ms)
    const n = displayJid.split('@')[0]
    const avisoPadrao = duracao === null ? '\n_(sin tiempo indicado: usé 30 días)_' : ''
    return conn.reply(m.chat, `✅ ${wasPremium ? 'PREMIUM EXTENDIDO' : 'PREMIUM ACTIVADO'}\n\n───────────\n@${n}\n⏳ Validez: ${formatRemaining(premiumTime)}${avisoPadrao}`, m, { mentions: [displayJid] })
}

handler.help = ['addprem @user 30d', 'delprem @user', 'listprem']
handler.tags = ['owner']
handler.command = ['addprem', 'darprem', 'addpremium', 'delprem', 'removeprem', 'rmprem', 'tirarprem', 'delpremium', 'listprem', 'premlist', 'listapremium', 'listavip']
handler.rowner = true

export default handler
