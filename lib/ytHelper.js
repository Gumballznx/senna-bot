import path from 'path'
import fs from 'fs'
import axios from 'axios'
import { pipeline } from 'stream/promises'
import { exec } from 'child_process'
import { promisify } from 'util'
import { ytResolve, ytResolveSized, ytResolveBest } from './savetube.js'

const execAsync = promisify(exec)

const tmpDir = path.join(process.cwd(), 'tmp')
if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true })

let COBALT_APIS = [
    'https://cobalt.api.scity.gov.mn',
    'https://co.wuk.sh',
    'https://cobalt.tools',
    'https://nuko-c.meowing.de',
    'https://subito-c.meowing.de',
    'https://melon.clxxped.lol',
    'https://api-cobalt.eversiege.network',
    'https://api.qwkuns.me',
    'https://kitty.tame.gg'
]

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36'

function cleanMediaUrl(rawUrl) {
    if (!rawUrl) return ''
    try {
        let u = new URL(rawUrl.trim())
        if (u.hostname.includes('youtube.com') || u.hostname.includes('youtu.be')) {
            if (u.searchParams.has('v')) {
                const v = u.searchParams.get('v')
                return `https://www.youtube.com/watch?v=${v}`
            } else if (u.hostname.includes('youtu.be')) {
                const id = u.pathname.replace('/', '')
                if (id) return `https://www.youtube.com/watch?v=${id}`
            }
        }
        return rawUrl.trim().split('?')[0] || rawUrl.trim()
    } catch (e) {
        return rawUrl.trim()
    }
}

async function refreshCobaltApis() {
    try {
        const res = await axios.get('https://cobalt.directory/api/working?type=api', {
            headers: { 'User-Agent': USER_AGENT },
            timeout: 7000
        })
        const list = res.data?.data?.youtube || res.data?.data?.general
        if (Array.isArray(list) && list.length > 0) {
            COBALT_APIS = [...new Set([...list, ...COBALT_APIS])]
            console.log(`[YouTube Downloader] Updated Cobalt APIs list: ${COBALT_APIS.length} active instances.`)
        }
    } catch (e) {

        try {
            const res2 = await axios.get('https://instances.hyper.lol/instances.json', {
                headers: { 'User-Agent': USER_AGENT },
                timeout: 7000
            })
            if (Array.isArray(res2.data)) {
                const active = res2.data.filter(i => i.api && i.online).map(i => i.api)
                if (active.length > 0) {
                    COBALT_APIS = [...new Set([...active, ...COBALT_APIS])]
                    console.log(`[YouTube Downloader] Updated Cobalt APIs via hyper.lol: ${COBALT_APIS.length} instances.`)
                }
            }
        } catch (_) {}
    }
}
refreshCobaltApis().catch(console.error)
setInterval(() => refreshCobaltApis().catch(console.error), 30 * 60 * 1000)

/**
 * @param pre resultado já resolvido (de ytResolveSized), para não resolver de novo
 */
export async function downloadYT(url, type = 'video', pre = null) {
    const filename = `yt_${Date.now()}`
    const ext = type === 'audio' ? 'mp3' : 'mp4'
    const filePath = path.join(tmpDir, `${filename}.${ext}`)
    const rawPath = path.join(tmpDir, `${filename}_raw.tmp`)
    const targetUrl = cleanMediaUrl(url)

    try {
        console.log(`[YouTube Downloader] Phase 0: SaveTube... (${targetUrl})`)
        const st = pre?.url ? pre : await ytResolveBest(targetUrl, type === 'audio' ? 'audio' : 'video')
        const writer = fs.createWriteStream(filePath)
        const streamResponse = await axios({
            method: 'get',
            url: st.url,
            responseType: 'stream',
            headers: { 'User-Agent': USER_AGENT },
            timeout: 300000,
            maxContentLength: Infinity,
            maxBodyLength: Infinity
        })
        const ct = String(streamResponse.headers['content-type'] || '')
        if (ct.includes('text/html')) throw new Error('resposta HTML em vez de mídia')
        await pipeline(streamResponse.data, writer)
        const stats = fs.statSync(filePath)
        if (stats.size > 10000) {
            const cleanTitle = (st.title || filename).replace(/[^\w\s\-\.]/gi, '')
            console.log(`[YouTube Downloader] SaveTube OK: ${cleanTitle} (${(stats.size / 1024 / 1024).toFixed(1)} MB)`)
            return { filePath, title: cleanTitle, size: stats.size }
        }
        throw new Error(`archivo demasiado pequeño (${stats.size} bytes)`)
    } catch (err) {
        console.warn(`[YouTube Downloader] Phase 0 (SaveTube) falhou:`, err.message)
        try { if (fs.existsSync(filePath)) fs.unlinkSync(filePath) } catch (_) {}
    }

    try {
        const fg = (await import('fg-senna')).default
        console.log(`[YouTube Downloader] Phase 1: Resolving via fg-senna... (${targetUrl})`)
        const fgRes = type === 'audio' ? await fg.yta(targetUrl) : await fg.ytv(targetUrl)
        if (fgRes && fgRes.dl_url) {
            console.log(`[YouTube Downloader] fg-senna resolved: ${fgRes.title} (${fgRes.size}). Baixando stream...`)
            const writer = fs.createWriteStream(filePath)
            const streamResponse = await axios({
                method: 'get',
                url: fgRes.dl_url,
                responseType: 'stream',
                headers: { 'User-Agent': USER_AGENT },
                timeout: 300000,
                maxContentLength: Infinity,
                maxBodyLength: Infinity
            })
            await pipeline(streamResponse.data, writer)
            if (fs.existsSync(filePath)) {
                const stats = fs.statSync(filePath)
                if (stats.size > 100) {
                    const cleanTitle = (fgRes.title || filename).replace(/[^\w\s\-\.]/gi, '')
                    console.log(`[YouTube Downloader] fg-senna download completo: ${cleanTitle} (${(stats.size / 1024 / 1024).toFixed(1)} MB)`)
                    return {
                        filePath,
                        title: cleanTitle,
                        size: stats.size
                    }
                }
            }
        }
    } catch (err) {
        console.warn(`[YouTube Downloader] Phase 1 (fg-senna) falhou:`, err.message)
    }

    let resolvedData = null
    try {
        console.log(`[YouTube Downloader] Phase 2: Resolving URL in parallel via Cobalt APIs... (${targetUrl})`)
        const payload = type === 'audio' ? {
            url: targetUrl,
            videoQuality: '720',
            downloadMode: 'audio',
            audioFormat: 'mp3'
        } : {
            url: targetUrl,
            videoQuality: '720'
        }

        const promises = COBALT_APIS.map(async (api) => {
            try {
                const response = await axios.post(api, payload, {
                    headers: {
                        'Content-Type': 'application/json',
                        'Accept': 'application/json',
                        'User-Agent': USER_AGENT
                    },
                    timeout: 9000
                })
                const data = response.data
                if (data && (data.status === 'tunnel' || data.status === 'redirect') && data.url) {
                    return { data, api }
                }
                throw new Error(`Estado no soportado: ${data?.status}`)
            } catch (err) {
                throw new Error(`API ${api} falhou: ${err.message}`)
            }
        })
        resolvedData = await Promise.any(promises)
    } catch (err) {
        console.warn(`[YouTube Downloader] Todas as APIs Cobalt falharam na resolução.`)
    }

    if (resolvedData) {
        const { data, api } = resolvedData
        try {
            console.log(`[YouTube Downloader] Resolvido com sucesso via ${api}. Baixando arquivo...`)

            const writer = fs.createWriteStream(filePath)
            const streamResponse = await axios({
                method: 'get',
                url: data.url,
                responseType: 'stream',
                headers: { 'User-Agent': USER_AGENT },
                timeout: 120000
            })

            await pipeline(streamResponse.data, writer)

            if (fs.existsSync(filePath)) {
                const stats = fs.statSync(filePath)
                console.log(`[YouTube Downloader] Cobalt file downloaded size: ${stats.size} bytes`)
                if (stats.size > 100) {
                    const cleanTitle = (data.filename || filename).replace(/[^\w\s\-\.]/gi, '')
                    return {
                        filePath,
                        title: cleanTitle,
                        size: stats.size
                    }
                } else {
                    console.warn(`[YouTube Downloader] Cobalt file size is too small: ${stats.size} bytes`)
                }
            } else {
                console.warn(`[YouTube Downloader] Cobalt file does not exist after pipeline`)
            }
        } catch (err) {
            console.error(`[YouTube Downloader] Download do arquivo resolvido pela Cobalt falhou:`, err)
        }
    }

    try {
        console.log(`[YouTube Downloader] Phase 2: Falling back to local yt-dlp...`)
        let title = 'video'
        try {
            const { stdout } = await execAsync(
                `yt-dlp --no-warnings --print title "${targetUrl}"`,
                { timeout: 15000 }
            )
            title = stdout.trim() || title
        } catch (e) {}

        let cookiesFlag = ''
        const cookiesPath = path.join(process.cwd(), 'cookies.txt')
        if (fs.existsSync(cookiesPath)) {
            cookiesFlag = `--cookies "${cookiesPath}"`
            console.log(`[YouTube Downloader] Using YouTube cookies from ${cookiesPath}`)
        }

        let cmd
        if (type === 'audio') {
            cmd = `yt-dlp ${cookiesFlag} -f "ba[ext=m4a]/ba/b" --extract-audio --audio-format mp3 --audio-quality 128k --no-playlist --no-warnings -o "${filePath}" "${targetUrl}"`
        } else {
            cmd = `yt-dlp ${cookiesFlag} -f "bv*[height<=720][ext=mp4]+ba[ext=m4a]/bv*[height<=720]+ba/b[height<=720]/b" --merge-output-format mp4 --no-playlist --no-warnings -o "${filePath}" "${targetUrl}"`
        }

        await execAsync(cmd, { timeout: 120000 })

        let actualFile = filePath
        if (!fs.existsSync(filePath)) {
            const possibleFiles = fs.readdirSync(tmpDir).filter(f => f.startsWith(filename))
            if (possibleFiles.length > 0) {
                actualFile = path.join(tmpDir, possibleFiles[0])
                if (actualFile !== filePath) {
                    fs.renameSync(actualFile, filePath)
                    actualFile = filePath
                }
            }
        }

        if (!fs.existsSync(actualFile)) {
            throw new Error('yt-dlp did not produce output file.')
        }

        const stats = fs.statSync(actualFile)
        const cleanTitle = (title || filename).replace(/[^\w\s\-\.]/gi, '')

        return {
            filePath: actualFile,
            title: cleanTitle,
            size: stats.size
        }
    } catch (e) {
        console.error(`[YouTube Downloader] Phase 2 (yt-dlp) error:`, e)
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath)
        if (fs.existsSync(rawPath)) fs.unlinkSync(rawPath)
        const partials = fs.readdirSync(tmpDir).filter(f => f.startsWith(filename))
        partials.forEach(f => {
            try { fs.unlinkSync(path.join(tmpDir, f)) } catch (_) {}
        })
        throw new Error('YouTube bloqueó la solicitud o la API está fuera de línea. Inténtalo de nuevo más tarde.')
    }
}

export async function getYTInfo(url) {
    const targetUrl = cleanMediaUrl(url)
    try {
        const st = await ytResolve(targetUrl, 'audio')
        if (st?.title) return { title: st.title }
    } catch (e) {}
    for (const api of COBALT_APIS) {
        try {
            const response = await axios.post(api, {
                url: targetUrl
            }, {
                headers: {
                    'Content-Type': 'application/json',
                    'Accept': 'application/json',
                    'User-Agent': USER_AGENT
                },
                timeout: 8000
            })
            if (response.data && response.data.filename) {
                return { title: response.data.filename }
            }
        } catch (e) {}
    }

    try {
        let cookiesFlag = ''
        const cookiesPath = path.join(process.cwd(), 'cookies.txt')
        if (fs.existsSync(cookiesPath)) cookiesFlag = `--cookies "${cookiesPath}"`

        const { stdout } = await execAsync(
            `yt-dlp ${cookiesFlag} --no-warnings --print "%(title)s" "${targetUrl}"`,
            { timeout: 15000 }
        )
        return { title: stdout.trim() || 'video' }
    } catch (e) {
        return { title: 'video' }
    }
}

export async function downloadCobalt(url) {
    const filename = `cobalt_${Date.now()}`
    const targetUrl = cleanMediaUrl(url)

    for (const api of COBALT_APIS) {
        try {
            console.log(`[Cobalt Downloader] Resolving via ${api}... (${targetUrl})`)
            const response = await axios.post(api, {
                url: targetUrl,
                videoQuality: '720'
            }, {
                headers: {
                    'Content-Type': 'application/json',
                    'Accept': 'application/json',
                    'User-Agent': USER_AGENT
                },
                timeout: 9000
            })

            const data = response.data
            if (data && (data.status === 'tunnel' || data.status === 'redirect') && data.url) {
                console.log(`[Cobalt Downloader] Successfully resolved: ${data.filename || 'media'}`)

                const finalFilename = data.filename || `media_${Date.now()}.mp4`
                const finalExt = path.extname(finalFilename) || '.mp4'
                const finalPath = path.join(tmpDir, `${filename}${finalExt}`)

                const writer = fs.createWriteStream(finalPath)
                const streamResponse = await axios({
                    method: 'get',
                    url: data.url,
                    responseType: 'stream',
                    headers: { 'User-Agent': USER_AGENT },
                    timeout: 120000
                })

                await pipeline(streamResponse.data, writer)

                if (fs.existsSync(finalPath)) {
                    const stats = fs.statSync(finalPath)
                    if (stats.size > 100) {
                        const cleanTitle = finalFilename.replace(/[^\w\s\-\.]/gi, '')
                        return {
                            filePath: finalPath,
                            title: cleanTitle,
                            size: stats.size
                        }
                    }
                }
            } else if (data && data.status === 'picker' && data.picker && data.picker.length > 0) {
                console.log(`[Cobalt Downloader] Picker resolved with ${data.picker.length} items`)
                return {
                    isPicker: true,
                    items: data.picker.map(item => item.url)
                }
            }
        } catch (err) {
            console.warn(`[Cobalt Downloader] API ${api} failed: ${err.message}`)
        }
    }
    return null
}

export async function searchYouTube(query) {
    if (!query) return { videos: [] }

    try {
        const res = await axios.post('https://www.youtube.com/youtubei/v1/search', {
            context: {
                client: {
                    clientName: 'WEB',
                    clientVersion: '2.20240401.00.00',
                    hl: 'pt',
                    gl: 'BR'
                }
            },
            query: query.trim()
        }, {
            headers: {
                'Content-Type': 'application/json',
                'User-Agent': USER_AGENT
            },
            timeout: 8000
        })

        const sections = res.data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || []
        const videos = []

        for (const sec of sections) {
            const items = sec.itemSectionRenderer?.contents || []
            for (const item of items) {
                const v = item.videoRenderer
                if (v && v.videoId) {
                    const title = v.title?.runs?.map(r => r.text).join('') || v.title?.simpleText || 'Vídeo'
                    const timestamp = v.lengthText?.simpleText || '0:00'
                    const views = v.viewCountText?.simpleText || '0'
                    const ago = v.publishedTimeText?.simpleText || ''
                    const thumbnail = v.thumbnail?.thumbnails?.[v.thumbnail.thumbnails.length - 1]?.url || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`

                    const parts = timestamp.split(':').map(Number)
                    let seconds = 0
                    if (parts.length === 2) seconds = parts[0] * 60 + parts[1]
                    else if (parts.length === 3) seconds = parts[0] * 3600 + parts[1] * 60 + parts[2]

                    videos.push({
                        type: 'video',
                        videoId: v.videoId,
                        url: `https://www.youtube.com/watch?v=${v.videoId}`,
                        title,
                        thumbnail,
                        image: thumbnail,
                        timestamp,
                        seconds,
                        views,
                        ago
                    })
                }
            }
        }

        if (videos.length > 0) {
            return { videos }
        }
    } catch (e) {
        console.warn(`[searchYouTube] Innertube API search falhou: ${e.message}`)
    }

    try {
        const yts = (await import('yt-search')).default
        const res = await yts(query)
        if (res && Array.isArray(res.videos) && res.videos.length > 0) {
            return res
        }
    } catch (e) {
        console.warn(`[searchYouTube] yt-search fallback falhou: ${e.message}`)
    }

    return { videos: [] }
}
