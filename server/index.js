import fs from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import express from 'express'
import cors from 'cors'
import multer from 'multer'
import { config } from './config.js'
import { store } from './store.js'
import { enqueueGeneration, resumePendingGenerations } from './pipeline.js'
import { ensureStorage, getRuntimeHealth, reviseScript, sendWorkEmail } from './services.js'
import { analyzeAndSplitMusic, analyzeTrackById, buildKnowledgeIndex, getKnowledgeStatus, getMusicCatalog, loadMusicCatalog } from './resources.js'

await ensureStorage()
await Promise.all([buildKnowledgeIndex(), loadMusicCatalog()])
const resumedJobs = await resumePendingGenerations()

const app = express()
const uploadDir = path.join(config.storageDir, 'uploads')
const upload = multer({
  dest: uploadDir,
  limits: { fileSize: 30 * 1024 * 1024 },
  fileFilter: (_request, file, callback) => callback(null, file.mimetype.startsWith('audio/') || /\.(wav|mp3|m4a|flac)$/i.test(file.originalname)),
})

app.use(cors())

function decodeOriginalName(name) {
  if (!name) return ''
  const decoded = Buffer.from(name, 'latin1').toString('utf8')
  return decoded.includes('\uFFFD') ? name : decoded
}

function normalizeParentRole(input) {
  if (!input || typeof input !== 'object') return null
  const role = String(input.role || '').trim()
  if (!role) return null
  if (role === '爸爸' || role === '妈妈') return { role, custom: '' }
  if (role === '其他家人') {
    const custom = String(input.custom || '').trim()
    if (!custom) return null
    return { role, custom: custom.slice(0, 20) }
  }
  return null
}
app.use(express.json({ limit: '1mb' }))
app.use('/media/music', express.static(config.musicDir, { acceptRanges: true }))
app.use('/media', express.static(config.storageDir, { acceptRanges: true }))

app.get('/api/health', async (_request, response) => {
  const runtime = await getRuntimeHealth()
  response.json({
    ok: runtime.indexTts.ready && runtime.ffmpeg.ready,
    services: {
      deepseek: { configured: Boolean(config.deepseek.apiKey), model: config.deepseek.model },
      indexTts: runtime.indexTts,
      ffmpeg: runtime.ffmpeg,
      qqMail: { configured: Boolean(config.qqMail.user && config.qqMail.authCode), user: config.qqMail.user || null },
    },
  })
})

app.post('/api/assets/audio', upload.single('audio'), async (request, response) => {
  if (!request.file) return response.status(400).json({ error: '请选择有效的音频文件' })
  const originalName = decodeOriginalName(request.file.originalname)
  const extension = path.extname(originalName) || '.wav'
  const finalName = `${request.file.filename}${extension}`
  const finalPath = path.join(uploadDir, finalName)
  await fs.rename(request.file.path, finalPath)
  response.status(201).json({ id: finalName, name: originalName, path: finalPath, url: `/media/uploads/${finalName}` })
})

app.post('/api/generations', async (request, response) => {
  const { referenceAudioId, babyName, gestationalAge, theme, request: specialRequest, prompt, track, musicVolume, targetMinutes, speechSpeed, parentRole, reviewScript } = request.body
  if (!referenceAudioId || !babyName) return response.status(400).json({ error: '宝宝姓名和参考音频不能为空' })
  const normalizedRole = normalizeParentRole(parentRole)
  if (!normalizedRole) return response.status(400).json({ error: '请选择是爸爸、妈妈还是其他家人在录音' })
  const referencePath = path.resolve(uploadDir, path.basename(referenceAudioId))
  try {
    await fs.access(referencePath)
  } catch {
    return response.status(400).json({ error: '参考音频不存在，请重新上传' })
  }
  const now = new Date().toISOString()
  const job = {
    id: randomUUID(),
    status: 'queued',
    progress: 5,
    message: '任务已进入制作队列',
    referencePath,
    input: {
      babyName: String(babyName).slice(0, 30),
      gestationalAge: gestationalAge || '未填写',
      theme: theme || 'story',
      request: specialRequest || '',
      track: track || 'moon',
      musicVolume: Number(musicVolume ?? 0.32),
      prompt: String(prompt || '').slice(0, 4000),
      targetMinutes: Math.max(1, Math.min(5, Number(targetMinutes ?? 3))),
      speechSpeed: Math.max(0.8, Math.min(1.2, Number(speechSpeed ?? 1))),
      parentRole: normalizedRole,
      reviewScript: reviewScript === true,
    },
    createdAt: now,
    updatedAt: now,
  }
  await store.createJob(job)
  enqueueGeneration(job)
  response.status(202).json(job)
})

app.get('/api/generations', async (request, response) => {
  const jobs = await store.listJobs()
  const status = request.query.status
  const filtered = status === 'active'
    ? jobs.filter(job => ['queued', 'writing', 'voicing', 'mixing'].includes(job.status))
    : jobs
  response.json(filtered
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map(({ referencePath: _referencePath, error: _error, ...job }) => job))
})

app.get('/api/generations/:id', async (request, response) => {
  const job = await store.getJob(request.params.id)
  if (!job) return response.status(404).json({ error: '生成任务不存在' })
  const { referencePath: _referencePath, error: _error, ...safeJob } = job
  response.json(safeJob)
})

app.post('/api/generations/:id/revise', async (request, response) => {
  const job = await store.getJob(request.params.id)
  if (!job) return response.status(404).json({ error: '生成任务不存在' })
  if (!['review', 'writing', 'queued'].includes(job.status)) {
    return response.status(400).json({ error: `当前状态 (${job.status}) 不支持修改文案` })
  }
  const { script, feedback } = request.body || {}
  try {
    if (typeof script === 'string' && script.trim()) {
      const updated = await store.updateJob(job.id, {
        script: script.trim(),
        status: 'voicing',
        progress: 38,
        message: '文案已更新，准备合成声音',
        input: { ...job.input, reviewScript: false },
      })
      enqueueGeneration(updated)
      return response.json({ ok: true, script: updated.script })
    }
    if (typeof feedback === 'string' && feedback.trim()) {
      const revised = await reviseScript(job.script || '', feedback.trim(), job.input)
      await store.updateJob(job.id, { script: revised, message: 'AI 已根据意见调整文案，请继续审核' })
      return response.json({ ok: true, script: revised })
    }
    return response.status(400).json({ error: '请提供要覆盖的 script 或给 AI 的 feedback' })
  } catch (error) {
    response.status(503).json({ error: error.message })
  }
})

app.get('/api/works', async (_request, response) => {
  const works = await store.listWorks()
  response.json(works.map(({ filePath: _filePath, ...work }) => work))
})

app.post('/api/works/:id/send', async (request, response) => {
  const works = await store.listWorks()
  const work = works.find(item => item.id === request.params.id)
  if (!work) return response.status(404).json({ error: '作品不存在' })
  if (!request.body.email) return response.status(400).json({ error: '请输入收件邮箱' })
  try {
    await sendWorkEmail({ to: request.body.email, work, attachmentPath: work.filePath })
    await store.updateWork(work.id, { status: '已发送', sentAt: new Date().toISOString(), sentTo: request.body.email })
    response.json({ ok: true })
  } catch (error) {
    response.status(503).json({ error: error.message })
  }
})

app.get('/api/knowledge', async (_request, response) => response.json(await store.listKnowledge()))
app.get('/api/knowledge/sources', async (_request, response) => response.json(getKnowledgeStatus()))
app.post('/api/knowledge/reindex', async (_request, response) => response.json(await buildKnowledgeIndex({ force: true }).then(() => getKnowledgeStatus())))
app.get('/api/music', async (_request, response) => response.json(getMusicCatalog()))
app.post('/api/music/analyze', async (_request, response) => response.json(await analyzeAndSplitMusic()))

const musicUpload = multer({
  dest: config.musicDir,
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_request, file, callback) => {
    const audioLike = file.mimetype && file.mimetype.startsWith('audio/')
    const videoLike = file.mimetype === 'video/mp4'
    const extensionOk = /\.(wav|mp3|m4a|flac|mp4)$/i.test(file.originalname)
    callback(null, (audioLike || videoLike || extensionOk))
  },
})

app.post('/api/music', musicUpload.single('audio'), async (request, response) => {
  if (!request.file) return response.status(400).json({ error: '请选择有效的音频文件（mp3 / wav / m4a / flac / mp4，≤50MB）' })
  const originalName = decodeOriginalName(request.file.originalname)
  const extension = path.extname(originalName).toLowerCase() || '.mp3'
  const finalName = `${randomUUID()}${extension}`
  const finalPath = path.join(config.musicDir, finalName)
  try {
    await fs.rename(request.file.path, finalPath)
  } catch (error) {
    return response.status(500).json({ error: `保存音乐文件失败：${error.message}` })
  }
  const baseTitle = path.parse(originalName).name || '未命名曲目'
  const record = {
    id: randomUUID(),
    title: baseTitle,
    fileName: finalName,
    originalName,
    uploadedAt: new Date().toISOString(),
    uploader: request.body.uploader?.toString().slice(0, 30) || 'operator',
    analyzed: false,
  }
  await store.createMusic(record)
  loadMusicCatalog().catch(() => {})
  response.status(201).json({ id: record.id, message: '已上传，正在分析…' })
  analyzeTrackById(record.id)
    .then(() => store.updateMusic(record.id, { analyzed: true }))
    .catch(async error => {
      console.error('[music] analyze failed', error)
      try { await store.updateMusic(record.id, { analyzed: false }) } catch { /* ignore */ }
    })
})

app.post('/api/music/:id/analyze', async (request, response) => {
  try {
    const result = await analyzeTrackById(request.params.id)
    response.json({ ok: true, segments: result.segments.length })
  } catch (error) {
    response.status(400).json({ error: error.message })
  }
})

app.delete('/api/music/:id', async (request, response) => {
  const record = await store.getMusic(request.params.id)
  if (!record) return response.status(404).json({ error: '曲目不存在' })
  const filePath = path.join(config.musicDir, record.fileName)
  const segmentDir = path.join(config.musicSegmentsDir, record.id)
  await fs.rm(filePath, { force: true })
  await fs.rm(segmentDir, { recursive: true, force: true })
  await store.deleteMusic(record.id)
  await loadMusicCatalog()
  response.json({ ok: true })
})
app.post('/api/knowledge', async (request, response) => {
  if (!request.body.title || !request.body.content) return response.status(400).json({ error: '标题和内容不能为空' })
  const item = {
    id: randomUUID(),
    title: request.body.title.trim(),
    content: request.body.content.trim(),
    category: request.body.category?.trim() || '自定义知识',
    enabled: request.body.enabled !== false,
    createdAt: new Date().toISOString(),
  }
  await store.createKnowledge(item)
  response.status(201).json(item)
})
app.put('/api/knowledge/:id', async (request, response) => {
  if (!request.body.title || !request.body.content) return response.status(400).json({ error: '标题和内容不能为空' })
  const item = await store.updateKnowledge(request.params.id, {
    title: request.body.title.trim(),
    content: request.body.content.trim(),
    category: request.body.category?.trim() || '自定义知识',
    enabled: request.body.enabled !== false,
  })
  if (!item) return response.status(404).json({ error: '知识条目不存在' })
  response.json(item)
})
app.delete('/api/knowledge/:id', async (request, response) => {
  const item = await store.deleteKnowledge(request.params.id)
  if (!item) return response.status(404).json({ error: '知识条目不存在' })
  response.json({ ok: true })
})

const distDir = path.join(config.rootDir, 'dist')
app.use(express.static(distDir))
app.get(/^(?!\/api(?:\/|$)|\/media(?:\/|$)).*/, (_request, response) => response.sendFile(path.join(distDir, 'index.html')))

app.use((error, _request, response, _next) => {
  console.error(error)
  response.status(500).json({ error: error.message || '服务器内部错误' })
})

app.listen(config.port, '127.0.0.1', () => {
  console.log(`Prenatal Studio API: http://127.0.0.1:${config.port}`)
  if (resumedJobs) console.log(`Resumed ${resumedJobs} pending generation job(s)`)
})
