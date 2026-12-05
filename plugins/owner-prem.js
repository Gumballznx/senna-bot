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
        fixos.forEach((n, i) => { out += `\n${lista.length + i + 1}. @${n} — vitalício (lista fixa do senna.config.js)` })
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
        return m.reply(`✳️ Marque a pessoa, responda a uma mensagem dela ou mande o número.\n\n📌 Exemplos:\n*${usedPrefix}addprem* @pessoa 30d\n*${usedPrefix}addprem* 258879116693 12h\n*${usedPrefix}addprem* @pessoa perm\n*${usedPrefix}delprem* @pessoa\n*${usedPrefix}listprem*\n\n⏱️ Tempo: 30d (dias) · 12h (horas) · 90m (minutos) · perm (vitalício)`)
    }

    if (/^(delprem|removeprem|rmprem|tirarprem|delpremium)$/.test(cmd)) {
        const { displayJid, changed } = await removeUserPremium(conn, user, m.isGroup ? m.chat : undefined)
        const n = displayJid.split('@')[0]
        if (!changed) return conn.reply(m.chat, `⚠️ NÃO ERA PREMIUM\n\n───────────\n@${n} não é premium, nada foi alterado.`, m, { mentions: [displayJid] })
        return conn.reply(m.chat, `✅ PREMIUM REMOVIDO\n\n───────────\n@${n} não é mais premium.`, m, { mentions: [displayJid] })
    }

    // addprem
    const ms = duracao === null ? PADRAO : duracao
    const { displayJid, premiumTime, wasPremium } = await addUserPremium(conn, user, m.isGroup ? m.chat : undefined, ms)
    const n = displayJid.split('@')[0]
    const avisoPadrao = duracao === null ? '\n_(sem tempo informado: usei 30 dias)_' : ''
    return conn.reply(m.chat, `✅ ${wasPremium ? 'PREMIUM ESTENDIDO' : 'PREMIUM ATIVADO'}\n\n───────────\n@${n}\n⏳ Validade: ${formatRemaining(premiumTime)}${avisoPadrao}`, m, { mentions: [displayJid] })
}

handler.help = ['addprem @user 30d', 'delprem @user', 'listprem']
handler.tags = ['owner']
handler.command = ['addprem', 'darprem', 'addpremium', 'delprem', 'removeprem', 'rmprem', 'tirarprem', 'delpremium', 'listprem', 'premlist', 'listapremium', 'listavip']
handler.rowner = true

export default handler
