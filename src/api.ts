export type ParentRole = { role: '爸爸' | '妈妈' | '其他家人'; custom: string }

export type GenerationJob = {
  id: string
  status: 'queued' | 'writing' | 'review' | 'voicing' | 'mixing' | 'complete' | 'failed'
  progress: number
  message: string
  script?: string
  workId?: string
  audioUrl?: string
}

export type Work = {
  id: string
  title: string
  babyName: string
  theme: string
  track: string
  duration: number
  status: string
  audioUrl: string
  createdAt: string
  parentRole?: ParentRole | null
  sentTo?: string | null
  sentAt?: string | null
}

export type MusicTrack = {
  id: string
  title: string
  fileName: string
  originalName: string
  duration: number
  segmentCount: number
  previewUrl: string | null
  sourceUrl: string
  uploadedAt: string
  uploader: string
  analyzed: boolean
}

export type KnowledgeStatus = {
  builtAt: string | null
  sourceCount: number
  chunkCount: number
  sources: Array<{ id: string; title: string; status: string; chunks: number }>
}

export type KnowledgeItem = {
  id: string
  title: string
  content: string
  category: string
  enabled: boolean
  createdAt?: string
  updatedAt?: string
}

export type Health = {
  ok: boolean
  services: {
    deepseek: { configured: boolean; model: string }
    indexTts: { configured: boolean; ready: boolean }
    ffmpeg: { configured: boolean; ready: boolean }
    qqMail: { configured: boolean; user: string | null }
  }
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, options)
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || `请求失败: ${response.status}`)
  return data
}

export const api = {
  async uploadAudio(file: File) {
    const body = new FormData()
    body.append('audio', file)
    return request<{ id: string; name: string; url: string }>('/api/assets/audio', { method: 'POST', body })
  },
  createGeneration(input: Record<string, unknown>) {
    return request<GenerationJob>('/api/generations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
  },
  getGeneration: (id: string) => request<GenerationJob>(`/api/generations/${id}`),
  getActiveGenerations: () => request<GenerationJob[]>('/api/generations?status=active'),
  reviseGeneration(id: string, body: { script?: string; feedback?: string }) {
    return request<{ ok: true; script: string }>(`/api/generations/${id}/revise`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  },
  sendWork(id: string, email: string) {
    return request<{ ok: true }>(`/api/works/${id}/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    })
  },
  getWorks: () => request<Work[]>('/api/works'),
  getKnowledge: () => request<KnowledgeItem[]>('/api/knowledge'),
  getKnowledgeSources: () => request<KnowledgeStatus>('/api/knowledge/sources'),
  createKnowledge(input: Omit<KnowledgeItem, 'id' | 'createdAt' | 'updatedAt'>) {
    return request<KnowledgeItem>('/api/knowledge', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
  },
  updateKnowledge(id: string, input: Omit<KnowledgeItem, 'id' | 'createdAt' | 'updatedAt'>) {
    return request<KnowledgeItem>(`/api/knowledge/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
  },
  deleteKnowledge(id: string) {
    return request<{ ok: true }>(`/api/knowledge/${id}`, { method: 'DELETE' })
  },
  reindexKnowledge: () => request<KnowledgeStatus>('/api/knowledge/reindex', { method: 'POST' }),
  getMusic: () => request<MusicTrack[]>('/api/music'),
  async uploadMusic(file: File, uploader = 'operator') {
    const body = new FormData()
    body.append('audio', file)
    body.append('uploader', uploader)
    return request<{ id: string; message: string }>('/api/music', { method: 'POST', body })
  },
  deleteMusic(id: string) {
    return request<{ ok: true }>(`/api/music/${id}`, { method: 'DELETE' })
  },
  analyzeMusic(id: string) {
    return request<{ ok: true; segments: number }>(`/api/music/${id}/analyze`, { method: 'POST' })
  },
  getHealth: () => request<Health>('/api/health'),
}
