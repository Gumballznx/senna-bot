import { downloadYT, getYTInfo } from '../lib/ytHelper.js'
import fs from 'fs'
import { sendVideoSmart } from '../lib/sendVideo.js'
import { policyFor } from '../lib/downloadPolicy.js'
import { diamondCheck, diamondCharge } from '../lib/diamondCharge.js'


let handler = async (m, { conn, args, usedPrefix, command, isPrems, isOwner }) => {
    if (!args || !args[0]) throw `✳️ Exemplo :\n${usedPrefix + command} https://youtu.be/YzkTFFwxtXI`
    if (!args[0].match(/youtu/gi)) throw `❎ Insira um link do YouTube válido`

    diamondCheck(m, { isPrems, isOwner, usedPrefix })
    let chat = global.db.data.chats[m.chat]
    m.react(rwait)

    try {

        let info = await getYTInfo(args[0]).catch(() => ({ title: 'video' }))
        let title = info.title || 'video'

        let { filePath, size } = await downloadYT(args[0], 'video')

        if (!fs.existsSync(filePath)) throw new Error('Falha ao baixar o arquivo')

        const pol = policyFor({ isOwner, isPrems })
        const limit = Math.round(pol.limitBytes / 1048576)
        let isLimit = pol.limitBytes < size

        if (isLimit) {
            fs.unlinkSync(filePath)
            return m.reply(`❎ *FG YTDL*\n\n▢ *⚖️ Tamanho*: ${(size / (1024 * 1024)).toFixed(2)} MB\n▢ _Supera o limite de download_ *+${limit} MB*${pol.limitHint}`)
        }

        await sendVideoSmart(conn, m.chat, filePath, title + '.mp4', `≡  *FG YTDL*

*📌 Titulo:* ${title}`, m)

        fs.unlinkSync(filePath)
        diamondCharge(m, { isPrems, isOwner }, 1)
        m.react(done)

    } catch (e) {
        console.error('[ytmp4] Erro:', e.message || e)
        await m.reply(`❎ Erro ao baixar: ${e.message || 'Falha no processamento'}`)
    }
}

handler.help = ['ytmp4 <enlace de YouTube>']
handler.tags = ['dl']
handler.command = ['ytmp4', 'fgmp4']

handler.menuDiamond = true // só para o menu mostrar (ⓓ); a cobrança é feita por lib/diamondCharge.js

export default handler
