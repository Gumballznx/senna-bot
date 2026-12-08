let precioDiamante = 200;
// Premium: 10 💎 por hora; os demais planos são calculados a partir da hora (24h/dia, 30 dias/mês, 365 dias/ano).
const HORA_MS = 3600000
export const PRECIO_PREMIUM_HORA = 10
export const PLANES_PREMIUM = [
  { id: 'h', nombre: 'hora(s)', horas: 1, alias: ['h'] },
  { id: 'd', nombre: 'día(s)', horas: 24, alias: ['d'] },
  { id: 'w', nombre: 'semana(s)', horas: 24 * 7, alias: ['w', 's', 'sem'] },
  { id: 'mes', nombre: 'mes(es)', horas: 24 * 30, alias: ['mes', 'mo'] },
  { id: 'a', nombre: 'año(s)', horas: 24 * 365, alias: ['a', 'y', 'año', 'ano'] },
]
// Permanente: 5 años de precio (para cambiar, edite este número de horas)
export const HORAS_PERMANENTE = 24 * 365 * 5
let handler = async (m, { conn, text, usedPrefix, command, args }) => {
  if (!args[1]) throw `📌 Ejemplo: *${usedPrefix + command}* <ID> <cantidad>\nEjemplo: *${usedPrefix + command}* _01_ 5\n\n*${usedPrefix}shop* Para ver todos los *Items*`;

  let option = args[0];
  let input = args[1];
  let user = global.db.data.users[m.sender];

  if (option === '01') {
    let sca = args[1];
    if (sca.toLowerCase() !== 'all' && !/^[1-9]\d*$/.test(sca)) throw `✳️ Debe ser un numero valido`;

    let all =  Math.floor(user.coin / precioDiamante)
   let count = sca.replace('all', all)
   count = Math.max(1, count)

    let totalCost = precioDiamante * count;

    if (user.coin >= totalCost) {
      user.coin -= totalCost;
      user.diamond += count;

      m.reply(`
┌─「 *COMPROBANTE* 」
‣ *Comprado:* Diamante
‣ *Cantidad comprada:* ${count.toLocaleString()} 💎
‣ *Gastado:* -${totalCost.toLocaleString()} 🪙
└──────────────`, null, fwc);
    } else {
      m.reply(`❎ No tienes suficientes Coins para comprar *${count}* 💎`, null, fwc);
    }
  } else if (option === '02') {
    const raw = String(input).toLowerCase()
    const permanente = /^(perm|permanente|vitalicio|lifetime)$/.test(raw)
    let plan = null, count = 1
    if (!permanente) {
      const mt = raw.match(/^(\d+)(h|d|w|s|sem|mes|mo|a|y|año|ano)$/)
      plan = mt ? PLANES_PREMIUM.find(p => p.alias.includes(mt[2])) : null
      count = mt ? parseInt(mt[1]) : 0
      if (!plan || !(count >= 1)) throw `✳️ Tiempo inválido.

*Ejemplos:*
${usedPrefix + command} 02 5h
${usedPrefix + command} 02 3d
${usedPrefix + command} 02 1w
${usedPrefix + command} 02 1mes
${usedPrefix + command} 02 1a
${usedPrefix + command} 02 perm

h = hora · d = día · w = semana · mes = mes (30 días) · a = año · perm = permanente`
    }

    const horas = permanente ? HORAS_PERMANENTE : plan.horas * count
    const precioPremium = horas * PRECIO_PREMIUM_HORA

    if (user.diamond >= precioPremium) {
      user.diamond -= precioPremium
      const now = Date.now()
      if (permanente) {
        user.premiumTime = -1
      } else if (user.premiumTime === -1) {
        // ya es permanente: no se rebaja
      } else if (now < user.premiumTime) {
        user.premiumTime += horas * HORA_MS
      } else {
        user.premiumTime = now + horas * HORA_MS
      }
      user.prem = true

      m.reply(`
┌─「 *COMPROBANTE* 」
‣ *Comprado:* Premium
‣ *Cantidad:* ${permanente ? 'Permanente' : `${count} ${plan.nombre}`}
‣ *Gastado:* -${precioPremium.toLocaleString()} 💎
└──────────────`, null, fwc)
    } else {
      m.reply(`❎ No tienes suficientes Diamantes para comprar ${permanente ? 'Premium permanente' : `${count} ${plan.nombre} de Premium`} (cuesta ${precioPremium.toLocaleString()} 💎).`, null, fwc)
    }
  } else {
    throw `✳️ Ese ítem no existe:\n\n*${usedPrefix}shop* para ver los itens disponibles`;
  }

};
handler.help = ['buy <item>'];
handler.tags = ['econ'];
handler.command = ['buy'];

export default handler;
