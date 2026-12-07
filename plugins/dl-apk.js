import fg from 'fg-senna'

let handler = async (m, { conn, text, usedPrefix, command }) => {
  if (!text) throw `✳️ Pesquise um aplicativo!\n\n📌 Exemplo:\n*${usedPrefix + command}* Spotify\n*${usedPrefix + command}* WhatsApp`

  m.react('⏳')

  try {

    let searchRes = await fg.apks(text)
    if (!searchRes || searchRes.length === 0) {
      throw 'App no encontrada. Prueba con un nombre más específico.'
    }

    let firstApp = searchRes[0]

    let appInfo = await fg.apkdl(firstApp.pkg)
    if (!appInfo || (!appInfo.download && !firstApp.dl_apk)) {
       throw 'No fue posible extraer el enlace del archivo APK.'
    }

    let name = appInfo.name || firstApp.name
    let developer = appInfo.developer || firstApp.developer || 'Desconhecido'
    let version = appInfo.version || 'N/A'
    let sizeMB = appInfo.size || 'Desconhecido'
    let icon = appInfo.icon || firstApp.icon
    let apkUrl = appInfo.download || firstApp.dl_apk

    let caption = `╭─「 📱 *APKPURE DOWNLOADER* 」
│
│ 📌 *Nome:* ${name}
│ 👤 *Dev:* ${developer}
│ 📦 *Tamanho:* ${sizeMB}
│ 🆙 *Versão:* ${version}
│ 🔍 *Pacote:* ${firstApp.pkg}
│
│ ⏳ *Enviando o ficheiro APK, por favor aguarde...*
╰──────────────`

    await conn.sendFile(m.chat, icon, 'icon.jpg', caption, m)

    await conn.sendMessage(
      m.chat,
      {
        document: { url: apkUrl },
        mimetype: 'application/vnd.android.package-archive',
        fileName: `${name.replace(/\s+/g, '_')}_v${version}.apk`,
        caption: `📦 *${name}*`
      },
      { quoted: m }
    )

    m.react('✅')
  } catch (e) {
    console.error('APK DL Error:', e)
    m.react('❌')
    m.reply(`❎ Error: ${e}`)
  }
}

handler.help = ['apk'].map(v => v + ' <app>')
handler.tags = ['dl']
handler.command = ['apk', 'modapk']
handler.diamond = true

export default handler
