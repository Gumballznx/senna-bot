// Lista os sub-bots (clones) conectados agora.
async function handler(m, { conn, usedPrefix }) {
  const ativos = (global.conns || []).filter(c => c?.user && (c.ws?.isOpen ?? c.ws?.socket?.readyState === 1))
  const vistos = new Set()
  const lista = []
  for (const c of ativos) {
    const numero = String(c.user.id || c.user.jid || '').split(':')[0].split('@')[0].replace(/\D/g, '')
    if (!numero || vistos.has(numero)) continue
    vistos.add(numero)
    lista.push({ numero, nome: c.user.name || c.user.verifiedName || 'Sub-bot' })
  }
  if (!lista.length) return m.reply('≡ *Sub-bots*\n\n▢ Nenhum sub-bot conectado agora.')
  const linhas = lista.map((v, i) => `_*${i + 1}.*_ *${v.nome}*\nwa.me/${v.numero}?text=${usedPrefix}help`).join('\n\n')
  m.reply(`≡ *Sub-bots conectados*\n\n▢ *Total:* ${lista.length}\n\n${linhas}`)
}
handler.help = ['bots']
handler.tags = ['bebot']
handler.command = ['listbot', 'listbots', 'bots', 'bebots', 'botlist']

export default handler
