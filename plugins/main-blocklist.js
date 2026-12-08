let handler = async (m, { conn }) => {

	await conn.fetchBlocklist().then(async data => {
		// A lista do WhatsApp vem em @lid (um identificador interno, NÃO é telefone). Antes saía "@" + dígitos do LID, que o
		// WhatsApp formatava como se fosse um número ("+1 11133000241300"). Agora converte para o número real quando dá
		// (mapeamento lid→número) e, quando o WhatsApp não revela, mostra "ID oculto" em vez de um número falso.
		let linhas = []
		let ocultos = 0
		for (let i of data) {
			let jid = String(i)
			let real = jid
			if (jid.endsWith('@lid')) real = (await conn.getJid(jid, m.chat).catch(() => null)) || jid
			if (real.endsWith('@s.whatsapp.net')) {
				linhas.push(`▢ +${real.split('@')[0].split(':')[0]}`)
			} else {
				ocultos++
				let id = jid.split('@')[0]
				linhas.push(`▢ ID oculto ${id.slice(0, 4)}…${id.slice(-4)}`)
			}
		}
		let txt = `*≡ Lista de Num Bloqueados*\n\n*Total:* ${data.length}\n\n┌─⊷\n${linhas.join('\n')}\n└───────────`
		if (ocultos) txt += `\n\n_${ocultos} sin número visible: WhatsApp no revela el número de estos contactos._`
		return conn.reply(m.chat, txt, m)
	}).catch(err => {
		console.log(err);
		throw "No hay bloqueados"
	})
}

handler.help = ['blocklist']
handler.tags = ['main']
handler.command = ['blocklist', 'listblock']

export default handler
