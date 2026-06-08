import fs from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { config } from './config.js'

const dbPath = path.join(config.storageDir, 'database.json')
const initialKnowledge = [
  { id: randomUUID(), title: '避免突然、强烈和紧张的语气变化', category: '语言指南', content: '胎教音频应使用稳定、温和、节奏舒缓的表达，避免制造惊吓和焦虑。', enabled: true },
  { id: randomUUID(), title: '在故事中自然使用宝宝的小名', category: '表达偏好', content: '称呼宝宝时应自然亲切，不要在每句话中重复宝宝姓名。', enabled: true },
  { id: randomUUID(), title: '孕晚期适合规律舒缓的内容', category: '孕周指南', content: '孕晚期内容应结构简单、情绪平稳，并保留适当停顿。', enabled: true },
  { id: randomUUID(), title: '家人寄语避免制造期待压力', category: '内容安全', content: '祝福应关注健康、陪伴和爱，避免对未来成绩、性格或职业提出要求。', enabled: true },
]

async function ensureDb() {
  await fs.mkdir(config.storageDir, { recursive: true })
  try {
    await fs.access(dbPath)
  } catch {
    await writeDb({ works: [], jobs: [], knowledge: initialKnowledge, music: [] })
  }
  try {
    const db = JSON.parse(await fs.readFile(dbPath, 'utf8'))
    if (!Array.isArray(db.music)) {
      db.music = []
      await writeDb(db)
    }
  } catch {
    // Corrupt db will be surfaced on next read.
  }
}

async function readDb() {
  await ensureDb()
  return JSON.parse(await fs.readFile(dbPath, 'utf8'))
}

async function writeDb(data) {
  await fs.mkdir(config.storageDir, { recursive: true })
  const temp = `${dbPath}.tmp`
  const payload = JSON.stringify(data, null, 2)
  await fs.writeFile(temp, payload, 'utf8')
  try {
    await fs.copyFile(temp, dbPath)
    await fs.unlink(temp)
  } catch (error) {
    if (error.code === 'ENOENT') {
      await fs.writeFile(dbPath, payload, 'utf8')
      await fs.unlink(temp).catch(() => {})
      return
    }
    try { await fs.rename(temp, dbPath) } catch (fallbackError) {
      await fs.unlink(temp).catch(() => {})
      throw fallbackError
    }
  }
}

let queue = Promise.resolve()
export async function transact(mutator) {
  let result
  queue = queue.then(async () => {
    const db = await readDb()
    result = await mutator(db)
    await writeDb(db)
  })
  await queue
  return result
}

export const store = {
  listWorks: () => readDb().then(db => db.works.sort((a, b) => b.createdAt.localeCompare(a.createdAt))),
  listJobs: () => readDb().then(db => db.jobs),
  listKnowledge: () => readDb().then(db => db.knowledge),
  getJob: id => readDb().then(db => db.jobs.find(job => job.id === id)),
  createJob: job => transact(db => { db.jobs.push(job); return job }),
  updateJob: (id, patch) => transact(db => {
    const job = db.jobs.find(item => item.id === id)
    if (!job) return null
    Object.assign(job, patch, { updatedAt: new Date().toISOString() })
    return job
  }),
  createWork: work => transact(db => { db.works.push(work); return work }),
  updateWork: (id, patch) => transact(db => {
    const work = db.works.find(item => item.id === id)
    if (!work) return null
    Object.assign(work, patch)
    return work
  }),
  createKnowledge: item => transact(db => { db.knowledge.push(item); return item }),
  updateKnowledge: (id, patch) => transact(db => {
    const item = db.knowledge.find(entry => entry.id === id)
    if (!item) return null
    Object.assign(item, patch, { updatedAt: new Date().toISOString() })
    return item
  }),
  deleteKnowledge: id => transact(db => {
    const index = db.knowledge.findIndex(entry => entry.id === id)
    if (index === -1) return null
    return db.knowledge.splice(index, 1)[0]
  }),
  listMusic: () => readDb().then(db => db.music || []),
  getMusic: id => readDb().then(db => (db.music || []).find(item => item.id === id)),
  findMusicByFileName: fileName => readDb().then(db => (db.music || []).find(item => item.fileName === fileName)),
  createMusic: item => transact(db => {
    if (!Array.isArray(db.music)) db.music = []
    db.music.push(item)
    return item
  }),
  updateMusic: (id, patch) => transact(db => {
    const item = (db.music || []).find(entry => entry.id === id)
    if (!item) return null
    Object.assign(item, patch)
    return item
  }),
  deleteMusic: id => transact(db => {
    const list = db.music || []
    const index = list.findIndex(entry => entry.id === id)
    if (index === -1) return null
    return list.splice(index, 1)[0]
  }),
}
