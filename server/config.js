import 'dotenv/config'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const serverDir = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(serverDir, '..')

export const config = {
  port: Number(process.env.API_PORT || 8787),
  rootDir,
  storageDir: path.resolve(rootDir, process.env.STORAGE_DIR || 'storage'),
  knowledgeDir: path.resolve(rootDir, process.env.KNOWLEDGE_DIR || '../knowledge'),
  musicDir: path.resolve(rootDir, process.env.MUSIC_DIR || '../music'),
  musicSegmentsDir: path.resolve(rootDir, process.env.MUSIC_SEGMENTS_DIR || 'storage/music-segments'),
  deepseek: {
    apiKey: process.env.DEEPSEEK_API_KEY || '',
    baseUrl: process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com',
    model: process.env.DEEPSEEK_MODEL || 'deepseek-v4-pro',
    reasoningEffort: process.env.DEEPSEEK_REASONING_EFFORT || 'high',
  },
  qqMail: {
    user: process.env.QQ_MAIL_USER || '',
    authCode: process.env.QQ_MAIL_AUTH_CODE || '',
  },
  wsl: {
    distro: process.env.WSL_DISTRO || 'Ubuntu',
    python: process.env.INDEXTTS_PYTHON || '/home/pipi/index-tts/.venv/bin/python',
    modelDir: process.env.INDEXTTS_MODEL_DIR || '/home/pipi/index-tts/checkpoints',
    hfCache: process.env.INDEXTTS_HF_CACHE || '/home/pipi/index-tts/checkpoints/hf_cache',
    hfEndpoint: process.env.HF_ENDPOINT || 'https://hf-mirror.com',
    apiUrl: process.env.INDEXTTS_API_URL || 'http://127.0.0.1:8790',
  },
}
