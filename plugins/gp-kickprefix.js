let handler = async (m, { conn, isAdmin, isBotAdmin, args, participants, groupMetadata }) => {

    if (!args[0] || isNaN(args[0])) return m.reply(`✳️ Ingresa el prefijo de un numero válido`)
    let prefix = args[0].replace(/[+]/g, '')
    let groupAdmins = participants.filter(p => p.admin)
    let ownergp = groupMetadata.owner || groupAdmins.find(p => p.admin === 'superadmin')?.id || m.chat.split`-`[0] + '@s.whatsapp.net'

    const delay = (time) => new Promise((res)=>setTimeout(res, time));

    // Em grupos com @lid o id do participante é um identificador interno, NÃO o telefone. Antes o prefixo era comparado com esse
    // identificador (v.startsWith(prefix)): ".kickpre 1" expulsava ~41% do grupo ao acaso e quase nunca quem era do país.
    // Agora compara com o NÚMERO REAL. Quem não tem número visível é PULADO (nunca expulso por palpite).
    const soNumero = j => (typeof j === 'string' && j.endsWith('@s.whatsapp.net')) ? j.split('@')[0].split(':')[0] : null
    const numeroReal = async (p) => {
        let n = soNumero(p.phoneNumber) || soNumero(p.jid) || soNumero(p.id)
        if (n) return n
        try { n = soNumero(await conn.getJid(p.id, m.chat)) } catch { n = null }
        return n || null
    }
    const botNum = soNumero(conn.user?.jid)
    const ownerNum = soNumero(groupMetadata.ownerPn) || soNumero(ownergp)

    let gpUser = []
    let semNumero = 0
    for (const p of participants) {
        const id = p.id || p.jid
        if (!id || id === conn.user.jid || id === ownergp) continue
        const n = await numeroReal(p)
        if (!n) { semNumero++; continue }
        if (n === botNum || n === ownerNum) continue
        if (n.startsWith(prefix)) gpUser.push(id)
    }
    const aviso = semNumero ? `\n\n_${semNumero} miembros sin número visible fueron omitidos (no se expulsan por suposición)._` : ''

    if (gpUser.length === 0) return m.reply(`✳️ El grupo no tiene miembros con el prefijo +${prefix}${aviso}`)

    m.reply(`✅ Excluindo *${gpUser.length}* usuarios del grupo${aviso}`)

    for (const users of gpUser) {
        try {
                await delay(1000)
                await conn.groupParticipantsUpdate(m.chat, [users], 'remove')
                await delay(10000)

        } catch (error) {
            console.log(error)
        }
    }
    m.reply(`✅ La Eliminación Finalizó`)
}
handler.help = ['kickpre <54>']
handler.tags = ['group']
handler.command = ['kickpre', 'kickprefix']
handler.admin = true
handler.group = true
handler.owner = false
handler.botAdmin = true

export default handler
