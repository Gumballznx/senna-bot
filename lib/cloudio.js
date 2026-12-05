// Interface de envio do Senna para os módulos de nuvem (lib/cloud/cloudlinks.js e serviços).
// Os módulos só conhecem { text, document, video }; aqui ligamos isso ao WhatsApp via `conn` e `m`.
import { sendVideoSmart } from './sendVideo.js'

export const senaIO = (conn, m, policy = null, tracker = null) => ({
    limitBytes: policy?.limitBytes,
    folderLimitBytes: policy?.folderLimitBytes,
    limitHint: policy?.limitHint || '',
    text: t => conn.sendMessage(m.chat, { text: t }, { quoted: m }),
    document: async ({ filePath, mimetype, fileName, caption }) => {
        const r = await conn.sendMessage(m.chat, { document: { url: filePath }, mimetype, fileName, caption }, { quoted: m })
        if (tracker) tracker.sent = true
        return r
    },
    video: async ({ filePath, fileName, caption }) => {
        const r = await sendVideoSmart(conn, m.chat, filePath, fileName, caption, m, { legendaPronta: true, limitBytes: policy?.limitBytes })
        if (tracker) tracker.sent = true
        return r
    }
})
