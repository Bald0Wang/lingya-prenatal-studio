import fs from 'node:fs/promises'
import path from 'node:path'
import { spawn } from 'node:child_process'
import http from 'node:http'
import https from 'node:https'
import nodemailer from 'nodemailer'
import { config } from './config.js'
import { resolveMusic } from './resources.js'

export function windowsToWsl(filePath) {
  const normalized = path.resolve(filePath).replaceAll('\\', '/')
  const match = normalized.match(/^([A-Za-z]):\/(.*)$/)
  if (!match) throw new Error(`无法转换为 WSL 路径: ${filePath}`)
  return `/mnt/${match[1].toLowerCase()}/${match[2]}`
}

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { windowsHide: true, ...options })
    let stdout = ''
    let stderr = ''
    child.stdout?.on('data', chunk => { stdout += chunk })
    child.stderr?.on('data', chunk => { stderr += chunk })
    child.on('error', reject)
    child.on('close', code => code === 0 ? resolve({ stdout, stderr }) : reject(new Error(`${command} 退出码 ${code}\n${stderr || stdout}`)))
  })
}

function postJsonLongRunning(url, payload) {
  return new Promise((resolve, reject) => {
    const target = new URL(url)
    const body = JSON.stringify(payload)
    const transport = target.protocol === 'https:' ? https : http
    const request = transport.request(target, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
      },
      timeout: 0,
    }, response => {
      let data = ''
      response.setEncoding('utf8')
      response.on('data', chunk => { data += chunk })
      response.on('end', () => {
        let result
        try {
          result = JSON.parse(data)
        } catch {
          return reject(new Error(`IndexTTS 返回了无效响应：${data.slice(0, 200)}`))
        }
        if ((response.statusCode || 500) >= 400) return reject(new Error(result.error || `IndexTTS API 请求失败: ${response.statusCode}`))
        resolve(result)
      })
    })
    request.setTimeout(0)
    request.on('error', reject)
    request.end(body)
  })
}

function fallbackScript({ babyName, theme, request, parentRole }) {
  const speaker = parentRoleLabel(parentRole)
  const themeOpening = {
    greeting: '清晨的光慢慢亮起来了',
    story: '今晚，月亮为我们打开了一本小小的故事书',
    knowledge: '今天，我们一起听听大自然温柔的声音',
    family: '今天，爸爸妈妈想把心里的爱说给你听',
  }[theme] || '今天，我们一起度过一段安静的时光'
  return `${babyName}，你好呀。我是${speaker}。${themeOpening}。${request || '无论外面的世界多么热闹，此刻我们都安静地陪在你的身边。'} 你不需要着急长大，只要安心感受每一次呼吸和每一份爱。愿你健康、自在，也愿你知道，我们一直期待与你见面。`
}

function parentRoleLabel(parentRole) {
  if (!parentRole) return '家人'
  if (parentRole.role === '其他家人' && parentRole.custom) return parentRole.custom
  return parentRole.role || '家人'
}

export async function generateScript(input, knowledge) {
  const targetCharacters = Math.round(Math.max(1, Math.min(5, input.targetMinutes || 3)) * 150)
  if (!config.deepseek.apiKey) return limitScript(fallbackScript(input), targetCharacters)
  const context = knowledge.filter(item => item.enabled).map(item => `- ${item.title}: ${item.content}`).join('\n')
  const customPrompt = input.prompt?.trim() || '请创作一段温柔、自然、适合朗读的胎教内容。称呼宝宝时自然亲切，避免说教、夸张承诺和制造压力。'
  const speaker = parentRoleLabel(input.parentRole)
  const systemPrompt = `你是一位专业、克制、温柔的胎教音频文案作者。当前正在以「${speaker}」的口吻为宝宝写一段话，请使用第一人称视角自然带出「${speaker}」或「我是${speaker}」这样的称呼。输出适合朗读的纯文本，不使用标题、列表、括号或舞台指示。遵守以下知识：\n${context}`
  const response = await fetch(`${config.deepseek.baseUrl.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.deepseek.apiKey}` },
    body: JSON.stringify({
      model: config.deepseek.model,
      temperature: 0.7,
      max_tokens: Math.ceil(targetCharacters * 1.4),
      reasoning_effort: config.deepseek.reasoningEffort,
      thinking: { type: 'enabled' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: `${customPrompt}\n\n宝宝小名：${input.babyName}\n阶段：${input.gestationalAge}\n主题：${input.theme}\n特别要求：${input.request || '无'}\n\n请严格控制在 ${Math.round(targetCharacters * 0.85)} 至 ${targetCharacters} 个汉字，直接输出朗读正文。` },
      ],
    }),
  })
  if (!response.ok) throw new Error(`DeepSeek 请求失败: ${response.status} ${await response.text()}`)
  const data = await response.json()
  return limitScript(data.choices?.[0]?.message?.content?.trim() || fallbackScript(input), targetCharacters)
}

function limitScript(script, maxCharacters) {
  if (script.length <= maxCharacters) return script
  const clipped = script.slice(0, maxCharacters)
  const sentenceEnd = Math.max(clipped.lastIndexOf('。'), clipped.lastIndexOf('！'), clipped.lastIndexOf('？'))
  return `${sentenceEnd > maxCharacters * 0.65 ? clipped.slice(0, sentenceEnd + 1) : clipped}。`
}

export async function reviseScript(currentScript, feedback, input) {
  const targetCharacters = Math.round(Math.max(1, Math.min(5, input.targetMinutes || 3)) * 150)
  const speaker = parentRoleLabel(input.parentRole)
  if (!config.deepseek.apiKey) throw new Error('未配置 DeepSeek API Key，无法修订文案')
  const response = await fetch(`${config.deepseek.baseUrl.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.deepseek.apiKey}` },
    body: JSON.stringify({
      model: config.deepseek.model,
      temperature: 0.6,
      max_tokens: Math.ceil(targetCharacters * 1.4),
      reasoning_effort: 'medium',
      thinking: { type: 'enabled' },
      messages: [
        { role: 'system', content: `你是一位专业、克制、温柔的胎教音频文案修订编辑。保持第一人称「${speaker}」口吻、保持原文风格、长度大致不变，仅按用户的修改意见调整。直接输出修订后的纯文本朗读正文，不使用标题、列表、括号或解释。` },
        { role: 'user', content: `原文：\n${currentScript}\n\n修改意见：\n${feedback}\n\n请输出修订后的完整朗读文案（仍以「${speaker}」的口吻），长度控制在 ${targetCharacters} 个汉字以内。` },
      ],
    }),
  })
  if (!response.ok) throw new Error(`DeepSeek 请求失败: ${response.status} ${await response.text()}`)
  const data = await response.json()
  return limitScript(data.choices?.[0]?.message?.content?.trim() || currentScript, targetCharacters)
}

export async function synthesizeSpeech({ referencePath, textPath, outputPath }) {
  const text = await fs.readFile(textPath, 'utf8')
  try {
    return await postJsonLongRunning(`${config.wsl.apiUrl}/synthesize`, {
      reference: windowsToWsl(referencePath),
      text,
      output: windowsToWsl(outputPath),
    })
  } catch (error) {
    try {
      const stat = await fs.stat(outputPath)
      if (stat.size > 1024 && await getDuration(outputPath) > 1) return { ok: true, output: outputPath, recoveredAfterDisconnect: true }
    } catch {
      // Preserve the original connection error when no valid result exists.
    }
    throw new Error(`IndexTTS 连接中断且未找到有效输出：${error.cause?.message || error.message}`)
  }
}

export async function adjustSpeechSpeed({ inputPath, outputPath, speed = 1 }) {
  const normalized = Math.max(0.8, Math.min(1.2, Number(speed) || 1))
  return run('ffmpeg', [
    '-y', '-i', inputPath, '-filter:a', `atempo=${normalized.toFixed(2)}`,
    '-ar', '22050', '-ac', '1', '-c:a', 'pcm_s16le', outputPath,
  ])
}

export async function mixAudio({ speechPath, outputPath, track = 'moon', volume = 0.32 }) {
  const selectedMusic = resolveMusic(track)
  if (selectedMusic) {
    const result = await run('ffmpeg', [
      '-y', '-i', speechPath, '-stream_loop', '-1', '-i', selectedMusic.filePath,
      '-filter_complex',
      `[1:a]volume=${Math.max(0, Math.min(1, volume))},afade=t=in:st=0:d=2[music];[0:a][music]amix=inputs=2:duration=first:dropout_transition=3,alimiter=limit=0.92[out]`,
      '-map', '[out]', '-ar', '22050', '-ac', '1', '-c:a', 'libmp3lame', '-q:a', '3', '-shortest', outputPath,
    ])
    return {
      ...result,
      music: {
        trackId: selectedMusic.id,
        title: selectedMusic.title,
        segment: selectedMusic.selectedSegment?.fileName || null,
      },
    }
  }
  const frequencies = { moon: [220, 329.63], forest: [174.61, 261.63], stars: [261.63, 392] }
  const [first, second] = frequencies[track] || frequencies.moon
  const filter = `sine=frequency=${first}:sample_rate=22050:duration=3600,volume=0.025[a];sine=frequency=${second}:sample_rate=22050:duration=3600,volume=0.012[b];[a][b]amix=inputs=2:normalize=0,lowpass=f=1200[bg]`
  return run('ffmpeg', [
    '-y', '-i', speechPath, '-filter_complex',
    `${filter};[bg]volume=${Math.max(0, Math.min(1, volume))}[music];[0:a][music]amix=inputs=2:duration=first:dropout_transition=2,alimiter=limit=0.92[out]`,
    '-map', '[out]', '-ar', '22050', '-ac', '1', '-c:a', 'libmp3lame', '-q:a', '3', outputPath,
  ])
}

export async function getDuration(filePath) {
  const result = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', filePath])
  return Number(result.stdout.trim()) || 0
}

export async function getRuntimeHealth() {
  const [tts, ffmpeg] = await Promise.allSettled([
    fetch(`${config.wsl.apiUrl}/health`, { signal: AbortSignal.timeout(2500) }).then(async response => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      return response.json()
    }),
    run('ffmpeg', ['-version']),
  ])
  return {
    indexTts: {
      configured: true,
      ready: tts.status === 'fulfilled' && tts.value.ok === true,
      distro: config.wsl.distro,
      error: tts.status === 'rejected' ? tts.reason.message : tts.value.error || null,
    },
    ffmpeg: {
      configured: true,
      ready: ffmpeg.status === 'fulfilled',
      error: ffmpeg.status === 'rejected' ? ffmpeg.reason.message : null,
    },
  }
}

export async function sendWorkEmail({ to, work, attachmentPath }) {
  if (!config.qqMail.user || !config.qqMail.authCode) throw new Error('QQ 邮箱尚未配置，请设置 QQ_MAIL_USER 和 QQ_MAIL_AUTH_CODE')
  const transport = nodemailer.createTransport({
    host: 'smtp.qq.com', port: 465, secure: true,
    auth: { user: config.qqMail.user, pass: config.qqMail.authCode },
  })
  await transport.sendMail({
    from: `"聆芽胎教声音工作室" <${config.qqMail.user}>`,
    to,
    subject: work.title,
    text: `您好，${work.title} 已制作完成。愿这段声音为家人带来一段安静、温柔的陪伴。`,
    attachments: [{ filename: `${work.title}.mp3`, path: attachmentPath }],
  })
}

export async function ensureStorage() {
  await Promise.all(['uploads', 'jobs', 'works'].map(folder => fs.mkdir(path.join(config.storageDir, folder), { recursive: true })))
}
