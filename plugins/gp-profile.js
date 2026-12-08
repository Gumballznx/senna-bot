import { createHash } from 'crypto'
import { xpRange } from '../lib/levelling.js'
let handler = async (m, { conn, usedPrefix, command}) => {

let who = m.quoted ? m.quoted.sender : m.mentionedJid && m.mentionedJid[0] ? m.mentionedJid[0] : m.fromMe ? conn.user.jid : m.sender
if (!(who in global.db.data.users)) throw `✳️ El usuario no se encuntra en mi base de datos`
let pp = await conn.profilePictureUrl(who, 'image').catch(_ => './src/avatar_contact.png')
let user = global.db.data.users[who]
let { name, exp, diamond, lastclaim, registered, regTime, age, level, role, warn, genero, prem, coin, bank} = global.db.data.users[who]
let { min, xp, max } = xpRange(user.level, global.multiplier)
let username = await conn.getName(who)
// remaining = XP do fim do nível − XP total (antes usava a largura do nível e mostrava valores absurdos)
let math = max - exp
// número real: o WhatsApp novo usa @lid; converte para o número de telefone quando possível
let realJid = ((await conn.getJid(who, m.chat).catch(() => null)) || who)
let phone = realJid.endsWith('@s.whatsapp.net') ? realJid.split('@')[0].split(':')[0] : ''
let botNum = (conn.user?.jid || '').split('@')[0].split(':')[0]
let isOwnerWho = !!phone && (phone === botNum || global.owner.some(v => String(Array.isArray(v) ? v[0] : v).replace(/\D/g, '') === phone))
let isFixedPrem = !!phone && global.prems.some(v => String(v).replace(/\D/g, '') === phone)
let premG = isOwnerWho || isFixedPrem || prem === true
let displayName = (registered && name) ? name : username
let sn = createHash('md5').update(who).digest('hex')

let str = `
┌───「 *PERFIL* 」
▢ *🔖Nombre:* ${displayName}${phone ? `\n▢ *🔗Link:* wa.me/${phone}` : ''}${registered ? `\n▢ *🎈Edad:* ${age}\n▢ *🧬Genero:* ${genero}` : ''}
▢ *🪙Coins:* ${bank.toLocaleString()}
▢ *💎Diamantes:* ${diamond.toLocaleString()}
▢ *🆙Nivel:* ${level}
▢ *⬆️XP:* Total ${exp} (${exp - min} / ${xp})\n${math <= 0 ? `Listo para *${usedPrefix}levelup*` : `_*${math}xp*_ para subir de Nivel`}
▢ *🏆Rango:* ${role}
▢ *📇Registrado:* ${registered ? '✅': '❎'}
▢ *🎟️Premium:* ${premG ? (isOwnerWho ? '✅ (Propietario)' : '✅') : '❎'}
└──────────────`
    conn.sendFile(m.chat, pp, 'perfil.jpg', str, m, false, { mentions: [who] })
    m.react(done)

}
handler.help = ['perfil', 'profile']
handler.tags = ['group']
handler.command = ['profile', 'perfil']

export default handler
