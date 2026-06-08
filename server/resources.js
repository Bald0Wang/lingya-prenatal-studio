import fs from 'node:fs/promises'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { PDFParse } from 'pdf-parse'
import { config } from './config.js'
import { store } from './store.js'

const indexPath = path.join(config.storageDir, 'knowledge-index.json')
let knowledgeIndex = { sources: [], chunks: [], builtAt: null }
let musicCatalog = []
let bm25Index = { documents: [], documentFrequency: new Map(), averageLength: 0 }

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { windowsHide: true })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', chunk => { stdout += chunk })
    child.stderr.on('data', chunk => { stderr += chunk })
    child.on('error', reject)
    child.on('close', code => code === 0 ? resolve({ stdout, stderr }) : reject(new Error(`${command} exited with ${code}\n${stderr || stdout}`)))
  })
}

function cleanText(text) {
  return text
    .replace(/\r/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function chunkText(text, sourceId, sourceTitle) {
  const paragraphs = cleanText(text).split(/\n{2,}/).filter(item => item.length > 40)
  const chunks = []
  let current = ''
  for (const paragraph of paragraphs) {
    if (current.length + paragraph.length > 1400 && current.length > 200) {
      chunks.push({ id: `${sourceId}-${chunks.length + 1}`, sourceId, sourceTitle, content: current })
      current = ''
    }
    current += `${paragraph}\n`
  }
  if (current.length > 100) chunks.push({ id: `${sourceId}-${chunks.length + 1}`, sourceId, sourceTitle, content: current })
  return chunks
}

async function listPdfSources() {
  const entries = await fs.readdir(config.knowledgeDir, { withFileTypes: true }).catch(() => [])
  return Promise.all(entries
    .filter(entry => entry.isFile() && entry.name.toLowerCase().endsWith('.pdf'))
    .map(async (entry, index) => {
      const filePath = path.join(config.knowledgeDir, entry.name)
      const stat = await fs.stat(filePath)
      return { id: `book-${index + 1}`, title: path.basename(entry.name, '.pdf'), filePath, size: stat.size, modifiedAt: stat.mtimeMs }
    }))
}

async function loadExistingIndex(sources) {
  try {
    const existing = JSON.parse(await fs.readFile(indexPath, 'utf8'))
    const fingerprint = sources.map(item => `${item.filePath}:${item.size}:${item.modifiedAt}`).join('|')
    if (existing.fingerprint === fingerprint) return existing
  } catch {
    // The index is rebuilt when absent or stale.
  }
  return null
}

export async function buildKnowledgeIndex({ force = false } = {}) {
  const sources = await listPdfSources()
  const existing = force ? null : await loadExistingIndex(sources)
  if (existing) {
    knowledgeIndex = existing
    rebuildBm25Index()
    return knowledgeIndex
  }

  const chunks = []
  const indexedSources = []
  for (const source of sources) {
    const parser = new PDFParse({ data: await fs.readFile(source.filePath) })
    try {
      const result = await parser.getText()
      const sourceChunks = chunkText(result.text, source.id, source.title)
      chunks.push(...sourceChunks)
      indexedSources.push({ ...source, status: 'indexed', chunks: sourceChunks.length })
    } catch (error) {
      indexedSources.push({ ...source, status: 'failed', chunks: 0, error: error.message })
    } finally {
      await parser.destroy()
    }
  }
  knowledgeIndex = {
    fingerprint: sources.map(item => `${item.filePath}:${item.size}:${item.modifiedAt}`).join('|'),
    sources: indexedSources.map(({ filePath: _filePath, ...source }) => source),
    chunks,
    builtAt: new Date().toISOString(),
  }
  await fs.writeFile(indexPath, JSON.stringify(knowledgeIndex), 'utf8')
  rebuildBm25Index()
  return knowledgeIndex
}

function tokenize(query) {
  const normalized = query.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ')
  const words = normalized.split(/\s+/).filter(term => term.length > 1 && !/\p{Script=Han}/u.test(term))
  const chinese = [...normalized.replace(/[^\p{Script=Han}]/gu, '')]
  const pairs = chinese.slice(0, -1).map((char, index) => char + chinese[index + 1])
  return [...words, ...pairs]
}

function rebuildBm25Index() {
  const documentFrequency = new Map()
  const documents = knowledgeIndex.chunks.map(chunk => {
    const tokens = tokenize(chunk.content)
    const frequencies = new Map()
    for (const token of tokens) frequencies.set(token, (frequencies.get(token) || 0) + 1)
    for (const token of frequencies.keys()) documentFrequency.set(token, (documentFrequency.get(token) || 0) + 1)
    return { chunk, frequencies, length: tokens.length }
  })
  bm25Index = {
    documents,
    documentFrequency,
    averageLength: documents.reduce((total, document) => total + document.length, 0) / Math.max(documents.length, 1),
  }
}

export function retrieveKnowledge(input, limit = 6) {
  const themeTerms = {
    greeting: '问候 陪伴',
    story: '故事 情绪 陪伴',
    knowledge: '知识 科普',
    family: '亲子 家庭 陪伴',
  }[input.theme] || ''
  const request = input.request || ''
  const terms = tokenize(`${request} ${request} ${request} ${input.gestationalAge || ''} ${themeTerms}`)
  const { documents, documentFrequency, averageLength } = bm25Index
  const documentCount = documents.length
  const k1 = 1.5
  const b = 0.75
  return documents
    .map(document => ({
      ...document.chunk,
      score: terms.reduce((score, term) => {
        const frequency = document.frequencies.get(term) || 0
        if (!frequency) return score
        const matchingDocuments = documentFrequency.get(term) || 0
        const idf = Math.log(1 + (documentCount - matchingDocuments + 0.5) / (matchingDocuments + 0.5))
        const normalizedFrequency = frequency * (k1 + 1)
          / (frequency + k1 * (1 - b + b * document.length / Math.max(averageLength, 1)))
        return score + idf * normalizedFrequency
      }, 0),
    }))
    .filter(chunk => chunk.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ score: _score, ...chunk }) => chunk)
}

export function getKnowledgeStatus() {
  return {
    retrievalStrategy: 'BM25',
    bm25: { k1: 1.5, b: 0.75, tokenizer: '中文双字词元 + 英文单词' },
    builtAt: knowledgeIndex.builtAt,
    sourceCount: knowledgeIndex.sources.length,
    chunkCount: knowledgeIndex.chunks.length,
    sources: knowledgeIndex.sources,
  }
}

function legacyTrackId(fileName, index) {
  if (/月光|beethoven|bilibili/i.test(fileName)) return 'moon'
  if (index === 0) return 'sleep'
  return `music-${index + 1}`
}

function looksMojibake(text) {
  if (!text) return false
  return /[À-ÿ]{2,}/.test(text)
}

function decodeMojibake(text) {
  if (!text) return text
  try {
    return Buffer.from(text, 'latin1').toString('utf8')
  } catch {
    return text
  }
}

function legacyTrackTitle(fileName) {
  if (/月光|beethoven|bilibili/i.test(fileName)) return '贝多芬月光奏鸣曲'
  if (/528|heal|sleep|疗愈|音樂盒/i.test(fileName)) return '528Hz 日系疗愈音乐盒'
  return path.parse(fileName).name
}

async function readDiskDuration(fileName) {
  try {
    const metadata = JSON.parse(await fs.readFile(path.join(config.musicDir, fileName.replace(/\.[^.]+$/, '.json')), 'utf8'))
    return Number(metadata.format?.duration_seconds || 0)
  } catch {
    return 0
  }
}

async function readSegments(trackId) {
  const segmentDir = path.join(config.musicSegmentsDir, trackId)
  try {
    const manifest = JSON.parse(await fs.readFile(path.join(segmentDir, 'analysis.json'), 'utf8'))
    return manifest.segments.map(segment => ({ ...segment, filePath: path.join(segmentDir, segment.fileName) }))
  } catch {
    return []
  }
}

export async function loadMusicCatalog() {
  const entries = await fs.readdir(config.musicDir, { withFileTypes: true }).catch(() => [])
  const files = entries.filter(entry => entry.isFile() && /\.(mp4|mp3|wav|m4a|flac)$/i.test(entry.name))
  const dbRecords = await store.listMusic()
  const recordsByFile = new Map(dbRecords.map(item => [item.fileName, item]))

  const seenFileNames = new Set()
  for (const record of dbRecords) {
    if (looksMojibake(record.originalName) || looksMojibake(record.title)) {
      const patch = {
        originalName: decodeMojibake(record.originalName || ''),
        title: decodeMojibake(record.title || '') || '未命名曲目',
      }
      try { await store.updateMusic(record.id, patch) } catch { /* ignore */ }
      record.originalName = patch.originalName
      record.title = patch.title
    }
  }
  const catalog = await Promise.all(files.map(async (entry, index) => {
    const legacyId = legacyTrackId(entry.name, index)
    const filePath = path.join(config.musicDir, entry.name)
    const duration = await readDiskDuration(entry.name)
    const segments = await readSegments(legacyId)

    let record = recordsByFile.get(entry.name)
    if (!record) {
      record = {
        id: legacyId,
        title: legacyTrackTitle(entry.name),
        fileName: entry.name,
        originalName: entry.name,
        uploadedAt: new Date(0).toISOString(),
        uploader: 'system',
        analyzed: segments.length > 0,
      }
      try { await store.createMusic(record) } catch { /* ignore duplicate */ }
    }
    seenFileNames.add(entry.name)
    return {
      id: record.id,
      title: record.title,
      filePath,
      fileName: entry.name,
      duration,
      segments,
      uploadedAt: record.uploadedAt,
      uploader: record.uploader,
      analyzed: record.analyzed,
      originalName: record.originalName,
    }
  }))

  for (const record of dbRecords) {
    if (!seenFileNames.has(record.fileName)) {
      try { await store.deleteMusic(record.id) } catch { /* ignore */ }
    }
  }

  musicCatalog = catalog
  return getMusicCatalog()
}

export function getMusicCatalog() {
  return musicCatalog.map(({ filePath: _filePath, segments, ...track }) => ({
    ...track,
    segmentCount: segments.length,
    previewUrl: segments[0] ? `/media/music-segments/${track.id}/${segments[0].fileName}` : null,
    sourceUrl: `/media/music/${encodeURIComponent(track.fileName)}`,
    segments: segments.map(({ filePath: _segmentPath, ...segment }) => segment),
  }))
}

export function resolveMusic(trackId) {
  const track = musicCatalog.find(item => item.id === trackId)
    || (trackId === 'moon' ? musicCatalog.find(item => item.id === 'moon') : musicCatalog.find(item => item.id !== 'moon'))
    || musicCatalog[0]
  if (!track?.segments?.length) return track
  const segment = track.segments[Math.floor(Math.random() * track.segments.length)]
  return { ...track, filePath: segment.filePath, selectedSegment: segment }
}

async function detectSilence(filePath) {
  const { stderr } = await run('ffmpeg', [
    '-hide_banner', '-i', filePath, '-af', 'silencedetect=noise=-42dB:d=1.2', '-f', 'null', 'NUL',
  ])
  const starts = [...stderr.matchAll(/silence_start:\s*([\d.]+)/g)].map(match => Number(match[1]))
  const ends = [...stderr.matchAll(/silence_end:\s*([\d.]+)/g)].map(match => Number(match[1]))
  return starts.map((start, index) => ({ start, end: ends[index] || start, midpoint: (start + (ends[index] || start)) / 2 }))
}

function chooseSegments(duration, silences, target = 300, minimum = 180, maximum = 420) {
  const boundaries = [0]
  let cursor = 0
  while (duration - cursor > maximum) {
    const candidates = silences
      .map(item => item.midpoint)
      .filter(point => point >= cursor + minimum && point <= cursor + maximum)
    const cut = candidates.length
      ? candidates.sort((a, b) => Math.abs(a - (cursor + target)) - Math.abs(b - (cursor + target)))[0]
      : Math.min(cursor + target, duration)
    boundaries.push(cut)
    cursor = cut
  }
  boundaries.push(duration)
  if (boundaries.length > 2 && duration - boundaries.at(-2) < 90) boundaries.splice(-2, 1)
  return boundaries.slice(0, -1).map((start, index) => ({
    index: index + 1,
    start,
    end: boundaries[index + 1],
    duration: boundaries[index + 1] - start,
  }))
}

export async function analyzeAndSplitMusic() {
  await fs.mkdir(config.musicSegmentsDir, { recursive: true })
  const results = []
  for (const track of musicCatalog) {
    results.push(await analyzeTrack(track))
  }
  await loadMusicCatalog()
  return results
}

export async function analyzeTrackById(trackId) {
  const track = musicCatalog.find(item => item.id === trackId)
  if (!track) throw new Error(`曲目不存在: ${trackId}`)
  const result = await analyzeTrack(track)
  await loadMusicCatalog()
  return result
}

async function analyzeTrack(track) {
  const trackDir = path.join(config.musicSegmentsDir, track.id)
  await fs.mkdir(trackDir, { recursive: true })
  const silences = await detectSilence(track.filePath)
  const segments = chooseSegments(track.duration, silences)
  const manifestSegments = []
  for (const segment of segments) {
    const fileName = `segment-${String(segment.index).padStart(2, '0')}.mp3`
    const outputPath = path.join(trackDir, fileName)
    await run('ffmpeg', [
      '-y', '-ss', String(segment.start), '-t', String(segment.duration), '-i', track.filePath, '-vn',
      '-af', `afade=t=in:st=0:d=2,afade=t=out:st=${Math.max(0, segment.duration - 3)}:d=3`,
      '-c:a', 'libmp3lame', '-q:a', '3', outputPath,
    ])
    manifestSegments.push({ ...segment, fileName })
  }
  const manifest = {
    trackId: track.id,
    title: track.title,
    sourceFile: track.fileName,
    strategy: 'silence-aware',
    settings: { silenceThreshold: '-42dB', silenceDuration: 1.2, targetSeconds: 300, minimumSeconds: 180, maximumSeconds: 420 },
    silencePoints: silences,
    segments: manifestSegments,
    analyzedAt: new Date().toISOString(),
  }
  await fs.writeFile(path.join(trackDir, 'analysis.json'), JSON.stringify(manifest, null, 2), 'utf8')
  try {
    await store.updateMusic(track.id, { analyzed: true })
  } catch { /* legacy rows may be missing */ }
  return manifest
}
