import fs from 'fs'
import path from 'path'
import { pipeline } from 'stream/promises'
import { File } from 'megajs'
import { ioLimit, mbs, finishPlan, sendPlanAsZips, sendDownloadedFile, FOLDER_MAX_FILES, defaultTmp } from './folderzip.js'
// Download do MEGA direto para o disco (não carrega o arquivo inteiro na memória).
export async function megaDownload(link, dir = defaultTmp(), maxBytes = 1900 * 1024 * 1024) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
    const file = File.fromURL(link)
    await file.loadAttributes()
    if (file.directory) throw new Error('Esse link é de uma pasta do MEGA; envie o link de um arquivo.')
    if (file.size > maxBytes) throw new Error(`Arquivo de ${mbs(file.size)} MB passa do seu limite de ${mbs(maxBytes)} MB por arquivo.`)
    const safeName = String(file.name || 'arquivo').replace(/[\\/:*?"<>|]/g, '_')
    const out = path.join(dir, `mega_${Date.now()}_${safeName}`)
    await pipeline(file.download(), fs.createWriteStream(out))
    return { filePath: out, name: file.name || 'arquivo', size: fs.statSync(out).size }
}

export default megaDownload

/** Baixa e envia um arquivo do MEGA (vídeo pelo envio inteligente; o resto como documento). */
export async function megaSend(io, link, caption = '') {
    const r = await megaDownload(link, defaultTmp(), ioLimit(io))
    await sendDownloadedFile(io, { filePath: r.filePath, name: r.name, size: r.size }, caption)
}

// ───────────── Pastas ─────────────

export const isMegaFolder = link => /mega\.nz\/(folder\/|#F!)/i.test(String(link))

/** Lista a pasta do MEGA (com subpastas) e devolve o plano SEM baixar nada. */
export async function megaPlanFolder(link) {
    const root = File.fromURL(link)
    await root.loadAttributes()
    if (!root.directory) throw new Error('Esse link não é de uma pasta do MEGA.')
    const items = []
    const walk = (node, prefix) => {
        for (const c of node.children || []) {
            if (c.directory) walk(c, `${prefix}${String(c.name).replace(/[\\/:*?"<>|]/g, '_')}/`)
            else items.push({ name: c.name, path: prefix, size: c.size || 0, node: c })
        }
    }
    walk(root, '')
    if (!items.length) throw new Error('A pasta está vazia.')
    if (items.length > FOLDER_MAX_FILES) throw new Error(`Pasta com mais de ${FOLDER_MAX_FILES} arquivos.`)
    return finishPlan({ name: root.name || 'pasta', items })
}

async function megaFetch(item, dir, maxBytes) {
    if ((item.size || 0) > maxBytes) throw new Error(`passa do limite de ${mbs(maxBytes)} MB`)
    const safe = String(item.name || 'arquivo').replace(/[\\/:*?"<>|]/g, '_')
    const out = path.join(dir, `mega_${Date.now()}_${Math.random().toString(36).slice(2, 6)}_${safe}`)
    await pipeline(item.node.download(), fs.createWriteStream(out))
    return { filePath: out, name: item.name, size: fs.statSync(out).size }
}

/** Baixa a pasta do MEGA e envia em um ou mais .zip. */
export async function megaFolderSend(io, link, caption = '') {
    const plan = await megaPlanFolder(link)
    return sendPlanAsZips(io, plan, megaFetch, caption)
}
