import fs from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { config } from './config.js'
import { store } from './store.js'
import { adjustSpeechSpeed, generateScript, getDuration, mixAudio, synthesizeSpeech } from './services.js'
import { retrieveKnowledge } from './resources.js'

let worker = Promise.resolve()

export function enqueueGeneration(job) {
  worker = worker.then(() => processGeneration(job)).catch(error => console.error('[pipeline]', error))
}

export async function resumePendingGenerations() {
  const jobs = await store.listJobs()
  const pending = jobs.filter(job => ['queued', 'writing', 'voicing', 'mixing'].includes(job.status))
  for (const job of pending) enqueueGeneration(job)
  return pending.length
}

async function processGeneration(job) {
  const jobDir = path.join(config.storageDir, 'jobs', job.id)
  await fs.mkdir(jobDir, { recursive: true })
  const scriptPath = path.join(jobDir, 'script.txt')
  const rawSpeechPath = path.join(jobDir, 'speech-raw.wav')
  const speechPath = path.join(jobDir, 'speech.wav')
  const outputName = `${job.id}.mp3`
  const outputPath = path.join(config.storageDir, 'works', outputName)

  try {
    let script = job.script
    if (!script) {
      await store.updateJob(job.id, { status: 'writing', progress: 15, message: '正在结合胎教知识库生成文案' })
      const manualKnowledge = await store.listKnowledge()
      const bookKnowledge = retrieveKnowledge(job.input)
      const knowledge = [...manualKnowledge, ...bookKnowledge.map(item => ({
        enabled: true,
        title: `${item.sourceTitle}（节选）`,
        content: item.content,
      }))]
      script = await generateScript(job.input, knowledge)
    }
    await fs.writeFile(scriptPath, script, 'utf8')
    await store.updateJob(job.id, { progress: 35, script, message: '文案已完成' })

    if (job.input.reviewScript) {
      await store.updateJob(job.id, { status: 'review', progress: 38, message: '请审核或修改文案后继续' })
      return
    }

    if (!await validAudio(rawSpeechPath)) {
      await store.updateJob(job.id, { status: 'voicing', progress: 45, message: 'IndexTTS GPU 正在生成专属声音' })
      await synthesizeSpeech({ referencePath: job.referencePath, textPath: scriptPath, outputPath: rawSpeechPath })
    }
    if (!await validAudio(speechPath)) {
      await store.updateJob(job.id, { progress: 68, message: `正在调整人声语速至 ${job.input.speechSpeed || 1}x` })
      await adjustSpeechSpeed({ inputPath: rawSpeechPath, outputPath: speechPath, speed: job.input.speechSpeed })
    }
    await store.updateJob(job.id, { progress: 75, message: '专属声音已完成，准备混音' })

    await store.updateJob(job.id, { status: 'mixing', progress: 82, message: 'FFmpeg 正在融合背景音乐' })
    const mixResult = await validAudio(outputPath)
      ? { music: job.music || null }
      : await mixAudio({ speechPath, outputPath, track: job.input.track, volume: job.input.musicVolume })
    const duration = await getDuration(outputPath)
    const existingWork = (await store.listWorks()).find(work => work.jobId === job.id)
    if (existingWork) {
      await store.updateJob(job.id, { status: 'complete', progress: 100, message: '作品已经准备好了', workId: existingWork.id, audioUrl: existingWork.audioUrl })
      return
    }
    const work = {
      id: randomUUID(),
      jobId: job.id,
      title: `给${job.input.babyName}的${themeLabel(job.input.theme)}`,
      babyName: job.input.babyName,
      theme: themeLabel(job.input.theme),
      track: job.input.track,
      music: mixResult.music || null,
      parentRole: job.input.parentRole || null,
      duration,
      script,
      status: '已保存',
      audioUrl: `/media/works/${outputName}`,
      filePath: outputPath,
      createdAt: new Date().toISOString(),
    }
    await store.createWork(work)
    await store.updateJob(job.id, { status: 'complete', progress: 100, message: '作品已经准备好了', workId: work.id, audioUrl: work.audioUrl })
  } catch (error) {
    const detail = String(error.message || error).slice(0, 500)
    await store.updateJob(job.id, { status: 'failed', message: `生成失败：${detail}`, error: error.stack })
  }
}

async function validAudio(filePath) {
  try {
    return (await fs.stat(filePath)).size > 1024 && await getDuration(filePath) > 1
  } catch {
    return false
  }
}

function themeLabel(theme) {
  return ({ greeting: '早安问候', story: '月光故事', knowledge: '自然启蒙', family: '爱的寄语' })[theme] || '专属陪伴'
}
