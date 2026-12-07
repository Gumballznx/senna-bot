import fs from 'fs'
import path from 'path'

// Motor genérico para "baixar uma pasta e mandar em .zip" (Google Drive, MEGA, MediaFire...).
// Cada serviço só precisa montar um PLANO e dizer como baixar um arquivo:
//   plan  = { name, items: [{ name, path, size, ...dadosDoServico }], unsupported: [] }
//   fetch = async (item, tmpDir, maxBytes) => ({ filePath, name, size })

// Pasta temporária: cada bot pode definir global.CLOUD_TMP_DIR; senão usa ./tmp
export const defaultTmp = () => global.CLOUD_TMP_DIR || path.join(process.cwd(), 'tmp')

export const PART_LIMIT = 1800 * 1024 * 1024            // cada .zip fica abaixo do limite de 2 GB do WhatsApp
export const FOLDER_TOTAL_LIMIT = 6 * 1024 * 1024 * 1024 // teto da pasta inteira (disco/tempo da VPS)
export const FOLDER_MAX_FILES = 300

/** Limite de bytes por arquivo de quem pediu (io.limitBytes); sem isso, o máximo do WhatsApp. */
export const ioLimit = io => io?.limitBytes || 1900 * 1024 * 1024

export const mbs = b => (b / 1048576).toFixed(b >= 1048576 * 100 ? 0 : 1)
export const safeName = n => String(n || 'archivo').replace(/[\\/:*?"<>|]/g, '_').trim() || 'archivo'

/** Agrupa arquivos em partes de até PART_LIMIT (um arquivo maior que isso fica de fora). */
export function splitParts(items, limit = PART_LIMIT) {
    const parts = []; const skipped = []
    let cur = { items: [], bytes: 0 }
    for (const it of items) {
        if (it.size > limit) { skipped.push(it); continue }
        if (cur.bytes + it.size > limit && cur.items.length) { parts.push(cur); cur = { items: [], bytes: 0 } }
        cur.items.push(it); cur.bytes += it.size
    }
    if (cur.items.length) parts.push(cur)
    return { parts, skipped }
}

/** Completa um plano bruto { name, items, unsupported } com total, partes e arquivos de fora. */
export function finishPlan(raw) {
    const items = [...raw.items].sort((a, b) => a.path.localeCompare(b.path) || a.name.localeCompare(b.name))
    const { parts, skipped } = splitParts(items)
    return { name: safeName(raw.name), items, parts, skipped, unsupported: raw.unsupported || [], total: items.reduce((n, x) => n + (x.size || 0), 0) }
}

async function buildZip(items, zipPath, tmpDir, fetchItem, onProgress, maxBytes = PART_LIMIT) {
    const mod = await import('archiver')
    // v7: archiver('zip', opts) · v8: new ZipArchive(opts)
    const zip = typeof mod.default === 'function' ? mod.default('zip', { zlib: { level: 1 } }) : new mod.ZipArchive({ zlib: { level: 1 } })
    const out = fs.createWriteStream(zipPath)
    const closed = new Promise((resolve, reject) => { out.on('close', resolve); zip.on('error', reject); out.on('error', reject) })
    zip.pipe(out)
    const failed = []; const used = new Set(); let ok = 0
    try {
        // Serviços com muitos arquivos pequenos (ex.: GitHub) podem pedir vários downloads ao mesmo tempo
        const conc = Math.max(1, fetchItem.concurrency || 1)
        for (let start = 0; start < items.length; start += conc) {
            const batch = items.slice(start, start + conc)
            const results = await Promise.all(batch.map(async f => {
                try { return { f, r: await fetchItem(f, tmpDir, maxBytes) } } catch (e) { return { f, e } }
            }))
            for (const [k, { f, r, e }] of results.entries()) {
                if (e) { failed.push(`${f.name} (${e.message})`); continue }
                const i = start + k
                let entry = `${f.path}${safeName(r.name)}`
                while (used.has(entry)) entry = entry.replace(/(\.[^./]*)?$/, `_${i}$1`)
                used.add(entry)
                zip.file(r.filePath, { name: entry })
                ok++
            }
            if (onProgress) onProgress(ok, items.length)
        }
        if (!ok) throw new Error('No pude descargar ningún archivo.')
        await zip.finalize()
        await closed
    } catch (e) {
        try { zip.abort() } catch (_) {}
        try { fs.unlinkSync(zipPath) } catch (_) {}
        throw e
    }
    return { ok, failed }
}

/** Refaz as partes do plano para o limite de quem pediu (grátis 1000 MB, premium 2000 MB; cada .zip fica abaixo disso). */
export function applyLimit(plan, limitBytes) {
    const limit = Math.min(limitBytes || PART_LIMIT, PART_LIMIT)
    const { parts, skipped } = splitParts(plan.items, limit)
    return { ...plan, parts, skipped, limit }
}

/** Baixa UMA parte do plano e monta o .zip no disco. */
export async function planPartZip(plan, partIndex, fetchItem, dir = defaultTmp(), onProgress = null) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
    const part = plan.parts[partIndex]
    const suffix = plan.parts.length > 1 ? `_parte${partIndex + 1}de${plan.parts.length}` : ''
    const zipPath = path.join(dir, `pasta_${Date.now()}_${plan.name}${suffix}.zip`)
    const tmpDir = path.join(dir, `pasta_tmp_${Date.now()}_${partIndex}`)
    fs.mkdirSync(tmpDir, { recursive: true })
    try {
        const { ok, failed } = await buildZip(part.items, zipPath, tmpDir, fetchItem, onProgress, plan.limit || PART_LIMIT)
        return { filePath: zipPath, name: `${plan.name}${suffix}.zip`, size: fs.statSync(zipPath).size, files: ok, total: part.items.length, failed }
    } finally {
        try { fs.rmSync(tmpDir, { recursive: true, force: true }) } catch (_) {}
    }
}

/**
 * Valida o plano, avisa o usuário, baixa cada parte e envia os .zip.
 * `io` é a interface de envio do bot: { text(t), document({filePath,mimetype,fileName,caption}), video({filePath,fileName,caption}) }
 */
export async function sendPlanAsZips(io, plan, fetchItem, caption = '') {
    // Limite de quem pediu (io.limitBytes / io.folderLimitBytes); sem isso, vale o máximo do WhatsApp
    if (io.limitBytes) plan = applyLimit(plan, io.limitBytes)
    const folderMax = io.folderLimitBytes || FOLDER_TOTAL_LIMIT
    const sendable = plan.parts.reduce((n, p) => n + p.bytes, 0)
    if (!plan.parts.length) {
        const biggest = plan.items.length ? mbs(Math.max(...plan.items.map(i => i.size))) : '0'
        throw new Error(`Ningún archivo de esa carpeta cabe en tu límite de ${mbs(plan.limit || PART_LIMIT)} MB por archivo. Archivo más grande: ${biggest} MB.${io.limitHint || ''}`)
    }
    if (sendable > folderMax) {
        throw new Error(`Carpeta demasiado grande (${mbs(sendable)} MB). Tu límite es de ${mbs(folderMax)} MB por carpeta.${io.limitHint || ''}`)
    }
    let resumo = `📁 *${plan.name}*\n📄 ${plan.items.length} archivos · ⚖️ ${mbs(plan.total)} MB`
    if (plan.parts.length > 1) resumo += `\n📦 Va en *${plan.parts.length} archivos .zip* (límite de ${mbs(plan.limit || PART_LIMIT)} MB por archivo)`
    if (sendable > 300 * 1024 * 1024) resumo += `\n⏳ Pode levar alguns minutos...`
    await io.text(resumo)

    const notSent = [...plan.skipped.map(x => `${x.path}${x.name} (${mbs(x.size)} MB, por encima del límite de ${mbs(plan.limit || PART_LIMIT)} MB)`), ...plan.unsupported]
    for (let i = 0; i < plan.parts.length; i++) {
        const r = await planPartZip(plan, i, fetchItem)
        try {
            let cap = `${caption}${caption ? '\n' : ''}📁 *${r.name}*\n📄 ${r.files}/${r.total} archivos · ⚖️ ${mbs(r.size)} MB`
            if (plan.parts.length > 1) cap += `\n📦 Parte ${i + 1} de ${plan.parts.length}`
            if (i === plan.parts.length - 1) {
                const problems = [...r.failed, ...notSent]
                if (problems.length) cap += `\n\n⚠️ No enviados:\n${problems.slice(0, 10).map(x => '• ' + x).join('\n')}${problems.length > 10 ? `\n… y ${problems.length - 10} más` : ''}`
            }
            await io.document({ filePath: r.filePath, mimetype: 'application/zip', fileName: r.name, caption: cap })
        } finally {
            try { fs.unlinkSync(r.filePath) } catch (_) {}
        }
    }
}

// ───────────── Utilitários comuns aos serviços ─────────────

const MIME = {
    mp4: 'video/mp4', mov: 'video/quicktime', mkv: 'video/x-matroska', avi: 'video/x-msvideo', webm: 'video/webm', m4v: 'video/x-m4v', '3gp': 'video/3gpp',
    mp3: 'audio/mpeg', m4a: 'audio/mp4', ogg: 'audio/ogg', wav: 'audio/wav', flac: 'audio/flac', opus: 'audio/ogg',
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp',
    pdf: 'application/pdf', zip: 'application/zip', rar: 'application/vnd.rar', '7z': 'application/x-7z-compressed', apk: 'application/vnd.android.package-archive',
    txt: 'text/plain', json: 'application/json', csv: 'text/csv', html: 'text/html',
    doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    tgz: 'application/gzip', gz: 'application/gzip', tar: 'application/x-tar', iso: 'application/x-iso9660-image', epub: 'application/epub+zip'
}
export const lookupMime = name => MIME[String(name).split('.').pop().toLowerCase()] || 'application/octet-stream'

/** Envia um arquivo já baixado: vídeo pelo envio inteligente (vídeo/documento); o resto como documento. */
export async function sendDownloadedFile(io, file, caption = '') {
    const type = lookupMime(file.name)
    const cap = `${caption}${caption ? '\n' : ''}📌 *Nome:* ${file.name}\n⚖️ *Tamanho:* ${mbs(file.size)} MB`
    try {
        if (/^video\//.test(type)) {
            const base = String(file.name).replace(/\.(mov|mkv|avi|webm|m4v|3gp)$/i, '')
            await io.video({ filePath: file.filePath, fileName: /\.mp4$/i.test(file.name) ? file.name : `${base}.mp4`, caption: cap })
        } else {
            await io.document({ filePath: file.filePath, mimetype: type, fileName: file.name, caption: cap })
        }
    } finally {
        try { fs.unlinkSync(file.filePath) } catch (_) {}
    }
}
