import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AudioLines,
  Baby,
  BookOpen,
  Check,
  ChevronRight,
  CircleHelp,
  Clock3,
  CloudUpload,
  FileAudio,
  FolderHeart,
  Headphones,
  Library,
  Mail,
  Menu,
  Mic2,
  Music2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Volume2,
  WandSparkles,
  X,
} from 'lucide-react'
import './App.css'
import { api, type KnowledgeItem, type KnowledgeStatus, type MusicTrack, type ParentRole, type Work } from './api'

type View = 'studio' | 'library' | 'music' | 'works' | 'settings'
type Stage = 'idle' | 'writing' | 'review' | 'voicing' | 'mixing' | 'complete'
type DisplayWork = {
  id?: string
  title: string
  date: string
  duration: string
  status: string
  theme: string
  track: string
  audioUrl?: string
  babyName?: string
  parentRole?: ParentRole | null
  sentTo?: string | null
  sentAt?: string | null
}

type DisplayTrack = {
  id: string
  title: string
  type: string
  duration: string
  color: string
  previewUrl?: string | null
  sourceUrl?: string | null
  analyzed?: boolean
}

const defaultCreationPrompt = '请创作一段温柔、自然、适合朗读的胎教内容。称呼宝宝时自然亲切，使用舒缓、具象且令人安心的表达；避免说教、夸张承诺、制造期待压力，以及医疗建议。'

function parentRoleLabel(role: '' | '爸爸' | '妈妈' | '其他家人', custom = '') {
  if (role === '其他家人' && custom.trim()) return custom.trim()
  if (role) return role
  return '家人'
}

function readableFileName(name: string) {
  if (!name) return ''
  try {
    const bytes = Uint8Array.from([...name], character => character.charCodeAt(0))
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    return /[\u4e00-\u9fff]/.test(decoded) ? decoded : name
  } catch {
    return name
  }
}

function usePersistentState<T>(key: string, initialValue: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const saved = localStorage.getItem(key)
      return saved === null ? initialValue : JSON.parse(saved)
    } catch {
      return initialValue
    }
  })
  useEffect(() => {
    localStorage.setItem(key, JSON.stringify(value))
  }, [key, value])
  return [value, setValue] as const
}

const navItems = [
  { id: 'studio' as View, label: '制作台', icon: WandSparkles },
  { id: 'library' as View, label: '知识库', icon: Library },
  { id: 'music' as View, label: '音乐库', icon: Headphones },
  { id: 'works' as View, label: '作品库', icon: FolderHeart },
  { id: 'settings' as View, label: '服务设置', icon: Settings },
]

const themes = [
  { id: 'greeting', title: '宝宝早安', detail: '温柔问候与一天的期待', color: 'mint' },
  { id: 'story', title: '睡前故事', detail: '舒缓节奏的想象故事', color: 'blue' },
  { id: 'knowledge', title: '自然启蒙', detail: '轻松认识声音与世界', color: 'amber' },
  { id: 'family', title: '爱的寄语', detail: '来自家人的专属祝福', color: 'rose' },
]

const demoWorks: DisplayWork[] = [
  { id: '', title: '给小满的晚安故事', date: '今天 20:18', duration: '08:32', status: '已发送', theme: '睡前故事', track: 'moon' },
  { id: '', title: '小满第一次认识春天', date: '6月5日 09:40', duration: '06:16', status: '已保存', theme: '自然启蒙', track: 'sleep' },
  { id: '', title: '爸爸妈妈想对你说', date: '6月3日 21:05', duration: '05:48', status: '已发送', theme: '爱的寄语', track: 'moon' },
  { id: '', title: '小满的早安问候', date: '6月1日 08:12', duration: '04:22', status: '已发送', theme: '宝宝早安', track: 'sleep' },
]

function Waveform({ compact = false }: { compact?: boolean }) {
  const bars = [12, 22, 16, 31, 19, 38, 25, 43, 18, 33, 48, 26, 39, 20, 45, 28, 36, 17, 29, 42, 23, 35, 15, 25, 38, 20, 31, 13]
  return (
    <div className={`waveform ${compact ? 'compact' : ''}`} aria-hidden="true">
      {bars.map((height, index) => <span key={index} style={{ height }} />)}
    </div>
  )
}

function Sidebar({ view, setView, mobileOpen, closeMobile }: { view: View; setView: (view: View) => void; mobileOpen: boolean; closeMobile: () => void }) {
  return (
    <aside className={`sidebar ${mobileOpen ? 'mobile-open' : ''}`}>
      <div className="brand">
        <div className="brand-mark"><AudioLines size={22} /></div>
        <div><strong>聆芽</strong><span>胎教声音工作室</span></div>
        <button className="icon-button mobile-close" onClick={closeMobile} aria-label="关闭菜单"><X size={20} /></button>
      </div>
      <nav>
        {navItems.map(item => (
          <button
            key={item.id}
            className={view === item.id ? 'active' : ''}
            onClick={() => { setView(item.id); closeMobile() }}
          >
            <item.icon size={19} /><span>{item.label}</span>
          </button>
        ))}
      </nav>
      <div className="side-status">
        <div className="status-head"><span className="online-dot" />服务运行中</div>
        <div className="service-row"><span>DeepSeek V4 Pro</span><Check size={15} /></div>
        <div className="service-row"><span>IndexTTS GPU</span><Check size={15} /></div>
        <div className="service-row"><span>FFmpeg 混音</span><Check size={15} /></div>
      </div>
      <div className="profile">
        <div className="avatar">林</div>
        <div><strong>林小姐</strong><span>专业版 · 12 次额度</span></div>
        <ChevronRight size={17} />
      </div>
    </aside>
  )
}

function Topbar({ title, openMenu }: { title: string; openMenu: () => void }) {
  return (
    <header className="topbar">
      <button className="icon-button mobile-menu" onClick={openMenu} aria-label="打开菜单"><Menu size={21} /></button>
      <div><span className="eyebrow">胎教音频创作中心</span><h1>{title}</h1></div>
      <div className="top-actions">
        <button className="icon-button" aria-label="帮助"><CircleHelp size={20} /></button>
        <button className="primary small"><Plus size={17} />新建作品</button>
      </div>
    </header>
  )
}

function StudioView() {
  const [babyName, setBabyName] = usePersistentState('prenatal.draft.babyName', '小满')
  const [parentRole, setParentRole] = usePersistentState<'' | '爸爸' | '妈妈' | '其他家人'>('prenatal.draft.parentRole', '')
  const [parentRoleCustom, setParentRoleCustom] = usePersistentState('prenatal.draft.parentRoleCustom', '')
  const [gestationalAgePreset, setGestationalAgePreset] = usePersistentState('prenatal.draft.gestationalAgePreset', '孕 26 周')
  const [gestationalAgeCustom, setGestationalAgeCustom] = usePersistentState('prenatal.draft.gestationalAgeCustom', '')
  const [gestationalAgeMode, setGestationalAgeMode] = usePersistentState<'preset' | 'custom'>('prenatal.draft.gestationalAgeMode', 'preset')
  const gestationalAge = gestationalAgeMode === 'custom' ? gestationalAgeCustom : gestationalAgePreset
  const setGestationalAge = (value: string) => {
    if (value === '__custom__') {
      setGestationalAgeMode('custom')
      return
    }
    setGestationalAgeMode('preset')
    setGestationalAgePreset(value)
  }
  const [selectedTheme, setSelectedTheme] = usePersistentState('prenatal.draft.theme', 'story')
  const [selectedTrack, setSelectedTrack] = usePersistentState('prenatal.draft.track', 'moon')
  const [referenceAudioId, setReferenceAudioId] = usePersistentState('prenatal.draft.referenceAudioId', '')
  const [referenceName, setReferenceName] = usePersistentState('prenatal.draft.referenceName', '')
  const [stage, setStage] = usePersistentState<Stage>('prenatal.job.stage', 'idle')
  const [playing, setPlaying] = useState(false)
  const [email, setEmail] = usePersistentState('prenatal.draft.email', 'family@qq.com')
  const [specialRequest, setSpecialRequest] = usePersistentState('prenatal.draft.request', '')
  const [creationPrompt, setCreationPrompt] = usePersistentState('prenatal.draft.prompt', defaultCreationPrompt)
  const [musicVolume, setMusicVolume] = usePersistentState('prenatal.draft.musicVolume', 32)
  const [targetMinutes, setTargetMinutes] = usePersistentState('prenatal.draft.targetMinutes', 3)
  const [speechSpeed, setSpeechSpeed] = usePersistentState('prenatal.draft.speechSpeed', 1)
  const [jobId, setJobId] = usePersistentState('prenatal.job.id', '')
  const [workId, setWorkId] = usePersistentState('prenatal.job.workId', '')
  const [audioUrl, setAudioUrl] = usePersistentState('prenatal.job.audioUrl', '')
  const [message, setMessage] = usePersistentState('prenatal.job.message', '')
  const [script, setScript] = usePersistentState('prenatal.job.script', '')
  const [reviewFeedback, setReviewFeedback] = useState('')
  const [reviewBusy, setReviewBusy] = useState(false)
  const [reviewError, setReviewError] = useState('')
  const [reviewScriptEnabled, setReviewScriptEnabled] = useState(false)
  const [tracks, setTracks] = useState<DisplayTrack[]>([])
  const [previewTrack, setPreviewTrack] = useState('')
  const previewAudio = useRef<HTMLAudioElement | null>(null)
  const uploaded = Boolean(referenceAudioId)
  const referenceDisplayName = readableFileName(referenceName)

  useEffect(() => {
    if (targetMinutes > 5 || targetMinutes < 1) setTargetMinutes(3)
  }, [targetMinutes, setTargetMinutes])

  useEffect(() => {
    api.getMusic().then(items => {
      setTracks(items.map((item, index) => ({
        id: item.id,
        title: item.title,
        type: `${item.analyzed ? `${item.segmentCount} 个乐段` : '尚未分析'}`,
        duration: `${Math.floor(item.duration / 60).toString().padStart(2, '0')}:${Math.round(item.duration % 60).toString().padStart(2, '0')}`,
        color: index === 0 ? '#3c8f84' : index === 1 ? '#5d83a7' : '#b4825f',
        previewUrl: item.previewUrl,
        sourceUrl: item.sourceUrl,
        analyzed: item.analyzed,
      })))
    }).catch(() => {})
  }, [])

  useEffect(() => {
    if (jobId) return
    api.getActiveGenerations().then(jobs => {
      if (jobs[0]) setJobId(jobs[0].id)
    }).catch(() => {})
  }, [jobId, setJobId])

  useEffect(() => {
    if (!jobId) return
    let cancelled = false
    async function restoreJob() {
      try {
        let current = await api.getGeneration(jobId)
        while (!cancelled && !['complete', 'failed', 'review'].includes(current.status)) {
          setStage(current.status === 'queued' ? 'writing' : current.status as Stage)
          setMessage(current.message)
          await new Promise(resolve => setTimeout(resolve, 2000))
          current = await api.getGeneration(jobId)
        }
        if (cancelled) return
        if (current.status === 'failed') {
          setStage('idle')
          setMessage(current.message)
          setJobId('')
          return
        }
        if (current.status === 'review') {
          setStage('review')
          setMessage(current.message)
          if (current.script) setScript(current.script)
          return
        }
        setStage('complete')
        setWorkId(current.workId || '')
        setAudioUrl(current.audioUrl || '')
        setMessage(current.message)
      } catch (error) {
        if (!cancelled) setMessage(error instanceof Error ? error.message : '恢复任务失败')
      }
    }
    restoreJob()
    return () => { cancelled = true }
  }, [jobId, setAudioUrl, setJobId, setMessage, setScript, setStage, setWorkId])

  async function resumePolling() {
    if (!jobId) return
    const cancelled = false
    try {
      let current = await api.getGeneration(jobId)
      while (!cancelled && !['complete', 'failed', 'review'].includes(current.status)) {
        setStage(current.status === 'queued' ? 'writing' : current.status as Stage)
        setMessage(current.message)
        await new Promise(resolve => setTimeout(resolve, 2000))
        current = await api.getGeneration(jobId)
      }
      if (cancelled) return
      if (current.status === 'failed') {
        setStage('idle')
        setMessage(current.message)
        setJobId('')
        return
      }
      if (current.status === 'review') {
        setStage('review')
        setMessage(current.message)
        if (current.script) setScript(current.script)
        return
      }
      setStage('complete')
      setWorkId(current.workId || '')
      setAudioUrl(current.audioUrl || '')
      setMessage(current.message)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '恢复任务失败')
    }
  }

  const progress = useMemo(() => ({ idle: 0, writing: 25, review: 38, voicing: 55, mixing: 82, complete: 100 }[stage]), [stage])

  async function reviseWithFeedback() {
    if (!jobId) return
    if (!reviewFeedback.trim()) {
      setReviewError('请输入对文案的修改意见')
      return
    }
    setReviewBusy(true)
    setReviewError('')
    try {
      const result = await api.reviseGeneration(jobId, { feedback: reviewFeedback.trim() })
      setScript(result.script)
      setReviewFeedback('')
      setMessage('AI 已修订文案，请继续审核或确认')
    } catch (error) {
      setReviewError(error instanceof Error ? error.message : 'AI 修订失败')
    } finally {
      setReviewBusy(false)
    }
  }

  async function confirmScript() {
    if (!jobId) return
    if (!script.trim()) {
      setReviewError('文案不能为空')
      return
    }
    setReviewBusy(true)
    setReviewError('')
    try {
      await api.reviseGeneration(jobId, { script: script.trim() })
      setStage('voicing')
      setMessage('文案已确认，正在合成声音')
      resumePolling()
    } catch (error) {
      setReviewError(error instanceof Error ? error.message : '提交失败')
    } finally {
      setReviewBusy(false)
    }
  }

  async function toggleTrackPreview(track: { id: string; title: string; previewUrl?: string | null; sourceUrl?: string | null }) {
    const playableUrl = track.previewUrl || track.sourceUrl
    if (!playableUrl) {
      setMessage('这首音乐暂时没有可预览的切片')
      return
    }
    const audio = previewAudio.current
    if (!audio) return
    if (previewTrack === track.id && !audio.paused) {
      audio.pause()
      return
    }
    audio.src = playableUrl
    audio.currentTime = 0
    try {
      await audio.play()
      setPreviewTrack(track.id)
    } catch {
      setPreviewTrack('')
      setMessage('浏览器阻止了自动播放，请再次点击播放按钮')
    }
  }

  async function uploadReference(file?: File) {
    if (!file) return
    try {
      setMessage('正在上传参考声音…')
      const result = await api.uploadAudio(file)
      setReferenceAudioId(result.id)
      setReferenceName(result.name)
      setMessage('')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '上传失败')
    }
  }

  async function beginGeneration() {
    if (!referenceAudioId) {
      setMessage('请先上传一段参考声音')
      return
    }
    if (!selectedTrack || !tracks.find(track => track.id === selectedTrack)) {
      setMessage('请先到「音乐库」上传曲子并选择一首作为背景')
      return
    }
    if (!parentRole) {
      setMessage('请选择当前录音的人是爸爸、妈妈还是其他家人')
      return
    }
    if (parentRole === '其他家人' && !parentRoleCustom.trim()) {
      setMessage('「其他家人」需要填写一个称呼，比如奶奶、姥姥、月嫂阿姨')
      return
    }
    try {
      setMessage('')
      setScript('')
      setReviewFeedback('')
      setReviewError('')
      const job = await api.createGeneration({
        referenceAudioId, babyName, gestationalAge,
        theme: selectedTheme, request: specialRequest, prompt: creationPrompt, track: selectedTrack,
        musicVolume: musicVolume / 100, targetMinutes, speechSpeed,
        parentRole: { role: parentRole, custom: parentRoleCustom.trim() },
        reviewScript: reviewScriptEnabled,
      })
      setStage('writing')
      setMessage(job.message)
      setJobId(job.id)
    } catch (error) {
      setStage('idle')
      setMessage(error instanceof Error ? error.message : '生成失败')
    }
  }

  async function sendEmail() {
    if (!workId) return
    try {
      await api.sendWork(workId, email)
      setMessage(`作品已发送至 ${email}`)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '发送失败')
    }
  }

  function startNewWork() {
    setStage('idle')
    setJobId('')
    setWorkId('')
    setAudioUrl('')
    setMessage('')
    setSpecialRequest('')
    setScript('')
    setReviewFeedback('')
    setReviewError('')
  }

  const stageText = {
    idle: '准备就绪',
    writing: 'DeepSeek 正在撰写专属内容',
    review: '请审核或修改文案',
    voicing: 'IndexTTS 正在生成温柔人声',
    mixing: 'FFmpeg 正在融合背景音乐',
    complete: '作品已经准备好了',
  }[stage]

  return (
    <div className="studio-grid">
      <main className="workflow">
        <div className="welcome-band">
          <div>
            <span className="eyebrow">今天也为宝宝留下一段声音</span>
            <h2>制作一份专属胎教音频</h2>
            <p>从熟悉的声音出发，用温和的内容与音乐陪伴宝宝。</p>
          </div>
          <div className="baby-badge"><Baby size={25} /><span><small>当前宝宝</small>{babyName || '未命名'}</span></div>
        </div>

        <section className="step-section">
          <div className="section-title"><span className="step-number">1</span><div><h3>宝宝与声音</h3><p>填写宝宝称呼，并上传家人的清晰声音样本。</p></div></div>
          <div className="two-column">
            <label className="field"><span>宝宝的小名</span><input value={babyName} onChange={e => setBabyName(e.target.value)} placeholder="例如：小满" /></label>
            <label className="field"><span>预产期 / 月龄</span><select value={gestationalAgeMode === 'custom' ? '__custom__' : gestationalAgePreset} onChange={event => setGestationalAge(event.target.value)}>
              <option value="孕 26 周">孕 26 周</option>
              <option value="孕 30 周">孕 30 周</option>
              <option value="孕 34 周">孕 34 周</option>
              <option value="出生 1 个月">出生 1 个月</option>
              <option value="__custom__">自定义…</option>
            </select></label>
          </div>
          {gestationalAgeMode === 'custom' && (
            <label className="field full gestational-custom-field"><span>自定义阶段 <em>可填孕周或预产日期</em></span><input value={gestationalAgeCustom} onChange={event => setGestationalAgeCustom(event.target.value)} placeholder="例如：孕 22 周 / 2026-09-15" maxLength={40} /></label>
          )}
          <div className="field full parent-role-field">
            <span>现在在录音的人是 <em>必选</em></span>
            <div className="parent-role-options">
              {(['爸爸', '妈妈', '其他家人'] as const).map(option => (
                <label key={option} className={`parent-role-option ${parentRole === option ? 'selected' : ''}`}>
                  <input type="radio" name="parentRole" value={option} checked={parentRole === option} onChange={() => setParentRole(option)} />
                  <span>{option}</span>
                </label>
              ))}
            </div>
            {parentRole === '其他家人' && (
              <input className="parent-role-custom" value={parentRoleCustom} onChange={event => setParentRoleCustom(event.target.value)} placeholder="例如：奶奶、姥姥、月嫂阿姨" maxLength={20} />
            )}
          </div>
          <label className={`upload-zone ${uploaded ? 'uploaded' : ''}`}>
            <input className="visually-hidden" type="file" accept="audio/*,.wav,.mp3,.m4a,.flac" onChange={event => uploadReference(event.target.files?.[0])} />
            {uploaded ? <><FileAudio size={25} /><span><strong>{referenceDisplayName}</strong><small>上传完成 · 点击替换</small></span><Check size={18} /></> :
              <><CloudUpload size={25} /><span><strong>上传一段参考声音</strong><small>建议 10–30 秒，环境安静、语气自然</small></span><span className="secondary">选择音频</span></>}
          </label>
        </section>

        <section className="step-section">
          <div className="section-title"><span className="step-number">2</span><div><h3>选择本次内容</h3><p>内容会经过胎教知识库增强，并自然地称呼宝宝。</p></div></div>
          <div className="theme-grid">
            {themes.map(theme => (
              <button key={theme.id} className={`theme-option ${theme.color} ${selectedTheme === theme.id ? 'selected' : ''}`} onClick={() => setSelectedTheme(theme.id)}>
                <span className="theme-icon">{theme.id === 'story' ? <BookOpen size={19} /> : theme.id === 'family' ? <Baby size={19} /> : <Sparkles size={19} />}</span>
                <strong>{theme.title}</strong><small>{theme.detail}</small>
                {selectedTheme === theme.id && <span className="selected-check"><Check size={13} /></span>}
              </button>
            ))}
          </div>
          <label className="field full"><span>想加入的特别内容 <em>可选</em></span><textarea value={specialRequest} onChange={event => setSpecialRequest(event.target.value)} placeholder={`今天想给${babyName}讲一个关于月亮和勇气的小故事，结尾带上爸爸妈妈的祝福。`} /></label>
          <label className="field full prompt-field"><span>DeepSeek 创作提示词 <em>可直接修改 · 预计最多 {targetMinutes * 150} 字</em></span><textarea value={creationPrompt} onChange={event => setCreationPrompt(event.target.value)} /></label>
          <div className="knowledge-strip"><BookOpen size={18} /><span><strong>已启用知识库增强</strong><small>胎教语言指南、孕周适宜内容、家庭称呼偏好</small></span><button>管理</button></div>
        </section>

        <section className="step-section">
          <div className="section-title"><span className="step-number">3</span><div><h3>搭配背景音乐</h3><p>背景音乐会自动避让人声，并控制在舒适响度。</p></div></div>
          <div className="track-list">
            {tracks.length === 0 && <div className="track-empty">音乐库还没有曲子，请到「音乐库」上传后再回来选择。</div>}
            {tracks.map(track => (
              <div key={track.id} className={`track-option ${selectedTrack === track.id ? 'selected' : ''}`} onClick={() => setSelectedTrack(track.id)}>
                <button type="button" className="track-play" style={{ background: track.color }} onClick={event => { event.stopPropagation(); toggleTrackPreview(track) }} aria-label={previewTrack === track.id ? `暂停预览 ${track.title}` : `预览 ${track.title}`}>
                  {previewTrack === track.id ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
                </button>
                <span><strong>{track.title}</strong><small>{track.type}</small></span>
                <Waveform compact />
                <span className="duration">{track.duration}</span>
                <span className="radio-mark">{selectedTrack === track.id && <span />}</span>
              </div>
            ))}
            <audio ref={previewAudio} onEnded={() => setPreviewTrack('')} onPause={() => setPreviewTrack('')} onTimeUpdate={event => {
              if (event.currentTarget.currentTime >= 30) event.currentTarget.pause()
            }} />
          </div>
          <div className="mix-controls">
            <label><span><Volume2 size={16} />背景音乐音量</span><input type="range" value={musicVolume} onChange={event => setMusicVolume(Number(event.target.value))} /><b>{musicVolume}%</b></label>
            <label><span><Mic2 size={16} />人声语速</span><input type="range" min="80" max="120" step="5" value={speechSpeed * 100} onChange={event => setSpeechSpeed(Number(event.target.value) / 100)} /><b>{speechSpeed.toFixed(2)}x</b></label>
            <label><span><Clock3 size={16} />文案时长</span><select value={targetMinutes} onChange={event => setTargetMinutes(Number(event.target.value))}><option value={1}>约 1 分钟 · 150 字</option><option value={2}>约 2 分钟 · 300 字</option><option value={3}>约 3 分钟 · 450 字</option><option value={5}>约 5 分钟 · 750 字</option></select></label>
          </div>
        </section>
      </main>

      <aside className="production-panel">
        <div className="panel-head"><div><span className="eyebrow">实时预览</span><h3>本次制作</h3></div><SlidersHorizontal size={19} /></div>
        <div className="cover-art"><div className="cover-rings"><Headphones size={39} /></div><span>专属胎教音频</span><strong>给{babyName || '宝宝'}的月光故事</strong><small>{parentRoleLabel(parentRole, parentRoleCustom)}的声音 · {tracks.find(item => item.id === selectedTrack)?.title || '尚未选曲'}</small></div>
        <div className="preview-player">
          <button onClick={() => setPlaying(!playing)} aria-label={playing ? '暂停' : '播放'}>{playing ? <Pause size={19} fill="currentColor" /> : <Play size={19} fill="currentColor" />}</button>
          <Waveform /><span>00:00</span>
        </div>
        {audioUrl && <audio className="result-audio" controls src={audioUrl} />}
        <div className="progress-block">
          <div><strong>{message || stageText}</strong><span>{progress}%</span></div>
          <div className="progress-track"><span style={{ width: `${progress}%` }} /></div>
          <ul>
            <li className={stage !== 'idle' ? 'done' : ''}><Sparkles size={15} />生成胎教文案</li>
            <li className={['voicing', 'mixing', 'complete'].includes(stage) ? 'done' : ''}><Mic2 size={15} />合成专属声音</li>
            <li className={['mixing', 'complete'].includes(stage) ? 'done' : ''}><Music2 size={15} />融合背景音乐</li>
          </ul>
        </div>
        {stage === 'review' ? (
          <div className="review-panel">
            <div className="review-head"><Sparkles size={16} /><strong>文案审核</strong><span>{script.length} 字</span></div>
            <textarea className="review-textarea" value={script} onChange={event => setScript(event.target.value)} placeholder="DeepSeek 生成的文案会显示在这里…" rows={8} />
            <label className="field"><span>给 AI 的修改意见 <em>可空</em></span><div className="review-feedback-row"><input value={reviewFeedback} onChange={event => setReviewFeedback(event.target.value)} placeholder="例如：开头再温柔一些，结尾加上宝宝的名字" disabled={reviewBusy} /><button className="secondary" disabled={reviewBusy || !reviewFeedback.trim()} onClick={reviseWithFeedback}>{reviewBusy ? '修订中…' : 'AI 修改'}</button></div></label>
            {reviewError && <div className="resend-status error">{reviewError}</div>}
            <button className="primary full-button" disabled={reviewBusy} onClick={confirmScript}>{reviewBusy ? <><span className="spinner" />提交中</> : <><Check size={17} />确认文案，继续生成</>}</button>
          </div>
        ) : stage === 'complete' ? (
          <div className="send-block">
            <label className="field"><span>发送至邮箱</span><input value={email} onChange={e => setEmail(e.target.value)} /></label>
            <button className="primary full-button" onClick={sendEmail}><Send size={17} />发送作品</button>
            <button className="secondary full-button" onClick={startNewWork}>开始制作新作品</button>
          </div>
        ) : (
          <>
            <label className="review-toggle">
              <input type="checkbox" checked={reviewScriptEnabled} onChange={event => setReviewScriptEnabled(event.target.checked)} disabled={stage !== 'idle'} />
              <span>审核文案 <em>生成后我能手动改或让 AI 修订</em></span>
            </label>
            <button className="primary generate-button" onClick={beginGeneration} disabled={stage !== 'idle'}>
              {stage === 'idle' ? <><WandSparkles size={18} />开始生成音频</> : <><span className="spinner" />正在制作中</>}
            </button>
          </>
        )}
        <p className="panel-note">生成内容仅用于家庭陪伴，不替代专业医疗建议。</p>
      </aside>
    </div>
  )
}

function MusicView() {
  const [items, setItems] = useState<MusicTrack[]>([])
  const [uploading, setUploading] = useState(false)
  const [previewing, setPreviewing] = useState('')
  const [dragging, setDragging] = useState(false)
  const [message, setMessage] = useState('')
  const previewAudio = useRef<HTMLAudioElement | null>(null)
  const fileInput = useRef<HTMLInputElement | null>(null)

  const load = async () => {
    try {
      setItems(await api.getMusic())
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '加载音乐库失败')
    }
  }

  useEffect(() => {
    api.getMusic().then(setItems).catch(error => setMessage(error instanceof Error ? error.message : '加载音乐库失败'))
  }, [])

  async function upload(file?: File | null) {
    if (!file) return
    setUploading(true)
    setMessage(`正在上传 ${file.name}…`)
    try {
      const result = await api.uploadMusic(file)
      setMessage(result.message || '已上传，正在分析…')
      await load()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '上传失败')
    } finally {
      setUploading(false)
    }
  }

  async function remove(id: string, title: string) {
    if (!window.confirm(`确认删除「${title}」吗？源文件和分析缓存会一并清除。`)) return
    setMessage('')
    try {
      await api.deleteMusic(id)
      setMessage(`已删除 ${title}`)
      await load()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '删除失败')
    }
  }

  async function reanalyze(id: string) {
    setMessage('正在重新分析…')
    try {
      const result = await api.analyzeMusic(id)
      setMessage(`已生成 ${result.segments} 个乐段`)
      await load()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '分析失败')
    }
  }

  function togglePreview(track: MusicTrack) {
    const audio = previewAudio.current
    if (!audio) return
    const playableUrl = track.previewUrl || track.sourceUrl
    if (!playableUrl) {
      setMessage('这首曲目暂时无法预览，请重新上传或分析。')
      return
    }
    if (previewing === track.id && !audio.paused) {
      audio.pause()
      return
    }
    audio.src = playableUrl
    audio.currentTime = 0
    audio.play().then(() => setPreviewing(track.id)).catch(() => {
      setPreviewing('')
      setMessage('浏览器阻止了自动播放，请再次点击播放')
    })
  }

  function handleDrop(event: React.DragEvent) {
    event.preventDefault()
    setDragging(false)
    const file = event.dataTransfer.files?.[0]
    if (file) upload(file)
  }

  const palette = ['#3c8f84', '#5d83a7', '#b4825f', '#a26360', '#7a8a6d']

  return <div className="page-content">
    <div className="page-intro"><div><span className="eyebrow">配音背景</span><h2>音乐库</h2><p>上传胎教背景音乐，试听后即可在「制作台」第 3 步直接选用。</p></div></div>
    <div
      className={`music-dropzone ${dragging ? 'dragging' : ''}`}
      onDragOver={event => { event.preventDefault(); setDragging(true) }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      onClick={() => fileInput.current?.click()}
    >
      <input ref={fileInput} className="visually-hidden" type="file" accept="audio/*,.mp3,.wav,.m4a,.flac,.mp4" onChange={event => upload(event.target.files?.[0])} />
      <CloudUpload size={28} />
      <div><strong>{uploading ? '正在上传并分析…' : '点击或拖拽音频文件到这里'}</strong><small>支持 mp3 / wav / m4a / flac / mp4，单个文件 ≤ 50MB</small></div>
      <span className="secondary">{uploading ? '处理中' : '选择文件'}</span>
    </div>
    {message && <div className="knowledge-status">{message}</div>}
    <section className="knowledge-table">
      <div className="table-head"><h3>已上传曲目（{items.length}）</h3></div>
      {items.length ? items.map((track, index) => <div key={track.id} className="music-row">
        <button type="button" className="track-play" style={{ background: palette[index % palette.length] }} onClick={() => togglePreview(track)} aria-label={previewing === track.id ? `暂停预览 ${track.title}` : `预览 ${track.title}`}>
          {previewing === track.id ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
        </button>
        <div className="music-info">
          <strong>{track.title}</strong>
          <small>{track.originalName} · {Math.floor(track.duration / 60).toString().padStart(2, '0')}:{Math.round(track.duration % 60).toString().padStart(2, '0')} · {track.analyzed ? `${track.segmentCount} 个乐段` : '尚未分析'}</small>
        </div>
        <span className="tag">{track.analyzed ? '可用' : '分析中'}</span>
        <button className="icon-button" aria-label="重新分析" onClick={() => reanalyze(track.id)} title="重新分析"><RefreshCw size={16} /></button>
        <button className="icon-button" aria-label={`删除 ${track.title}`} onClick={() => remove(track.id, track.title)} title="删除"><Trash2 size={16} /></button>
      </div>) : <div className="knowledge-empty">还没有上传过任何音乐，先添加第一首吧。</div>}
    </section>
    <audio ref={previewAudio} onPause={() => setPreviewing('')} onEnded={() => setPreviewing('')} onTimeUpdate={event => { if (event.currentTarget.currentTime >= 30) event.currentTarget.pause() }} />
  </div>
}

/*
function LegacyLibraryView() {
  const [sources, setSources] = useState([
    { title: '胎教语言与节奏指南', count: '18 条知识', updated: '今天更新', color: 'mint' },
    { title: '孕期自然启蒙素材', count: '32 条知识', updated: '6月5日更新', color: 'blue' },
    { title: '家庭称呼与表达偏好', count: '9 条知识', updated: '6月2日更新', color: 'rose' },
  ])
  useEffect(() => {
    api.getKnowledgeSources().then(status => {
      const colors = ['mint', 'blue', 'rose']
      setSources(status.sources.map((source, index) => ({
        title: source.title,
        count: `${source.chunks} 个检索片段`,
        updated: source.status === 'indexed' ? '已建立索引' : '索引失败',
        color: colors[index % colors.length],
      })))
    }).catch(() => {})
  }, [])
  return <div className="page-content">
    <div className="page-intro"><div><span className="eyebrow">提示词增强</span><h2>胎教知识库</h2><p>为大模型提供可信、温和且适合不同孕周的内容依据。</p></div><button className="primary"><Plus size={17} />添加知识</button></div>
    <div className="search-row"><Search size={18} /><input placeholder="搜索知识内容、标签或来源" /><button className="secondary"><SlidersHorizontal size={16} />筛选</button></div>
    <div className="library-grid">{sources.map(item => <article className="library-card" key={item.title}><div className={`library-icon ${item.color}`}><BookOpen size={22} /></div><h3>{item.title}</h3><p>用于生成前检索与提示词增强，确保内容表达更加自然和有针对性。</p><div><span>{item.count}</span><small>{item.updated}</small></div></article>)}</div>
    <section className="knowledge-table"><div className="table-head"><h3>最近知识条目</h3><button className="secondary">批量管理</button></div>{['避免突然、强烈和紧张的语气变化', '在故事中自然使用宝宝的小名', '孕晚期内容建议使用规律、舒缓的节奏', '家人寄语避免制造期待压力'].map((text, i) => <div className="knowledge-row" key={text}><span className="file-icon"><BookOpen size={17} /></span><div><strong>{text}</strong><small>{['语言指南', '表达偏好', '孕周指南', '内容安全'][i]} · 已启用</small></div><span className="tag">提示词增强</span><button className="icon-button"><ChevronRight size={17} /></button></div>)}</section>
  </div>
}

*/
function LibraryView() {
  const emptyForm = { title: '', category: '自定义知识', content: '', enabled: true }
  const [items, setItems] = useState<KnowledgeItem[]>([])
  const [sources, setSources] = useState<KnowledgeStatus['sources']>([])
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('全部分类')
  const [editing, setEditing] = useState<KnowledgeItem | null | 'new'>(null)
  const [form, setForm] = useState(emptyForm)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  const load = async () => {
    const [knowledge, status] = await Promise.all([api.getKnowledge(), api.getKnowledgeSources()])
    setItems(knowledge)
    setSources(status.sources)
  }

  useEffect(() => {
    Promise.all([api.getKnowledge(), api.getKnowledgeSources()]).then(([knowledge, status]) => {
      setItems(knowledge)
      setSources(status.sources)
    }).catch(error => setMessage(error.message))
  }, [])

  const categories = useMemo(() => ['全部分类', ...new Set(items.map(item => item.category))], [items])
  const visibleItems = useMemo(() => items.filter(item => {
    const matchesCategory = category === '全部分类' || item.category === category
    const needle = query.trim().toLowerCase()
    return matchesCategory && (!needle || `${item.title} ${item.content} ${item.category}`.toLowerCase().includes(needle))
  }), [items, query, category])

  const openNew = () => { setForm(emptyForm); setEditing('new'); setMessage('') }
  const openEdit = (item: KnowledgeItem) => {
    setForm({ title: item.title, category: item.category, content: item.content, enabled: item.enabled })
    setEditing(item)
    setMessage('')
  }
  const save = async () => {
    if (!form.title.trim() || !form.content.trim()) return setMessage('请填写标题和知识内容')
    setBusy(true)
    try {
      if (editing === 'new') await api.createKnowledge(form)
      else if (editing) await api.updateKnowledge(editing.id, form)
      await load()
      setEditing(null)
      setMessage('知识条目已保存')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '保存失败')
    } finally { setBusy(false) }
  }
  const remove = async () => {
    if (!editing || editing === 'new' || !window.confirm(`确认删除“${editing.title}”吗？`)) return
    setBusy(true)
    try {
      await api.deleteKnowledge(editing.id)
      await load()
      setEditing(null)
      setMessage('知识条目已删除')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '删除失败')
    } finally { setBusy(false) }
  }
  const reindex = async () => {
    setBusy(true)
    setMessage('正在重新解析书籍并建立 BM25 索引...')
    try {
      const status = await api.reindexKnowledge()
      setSources(status.sources)
      setMessage(`索引已重建，共 ${status.chunkCount} 个检索片段`)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '索引重建失败')
    } finally { setBusy(false) }
  }

  return <div className="page-content">
    <div className="page-intro"><div><span className="eyebrow">提示词增强</span><h2>胎教知识库</h2><p>为大模型提供可信、温和且适合不同孕周的内容依据。</p></div><button className="primary" onClick={openNew}><Plus size={17} />添加知识</button></div>
    <div className="search-row"><Search size={18} /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="搜索知识内容、标签或来源" /><SlidersHorizontal size={16} /><select className="filter-select" value={category} onChange={event => setCategory(event.target.value)}>{categories.map(value => <option key={value}>{value}</option>)}</select></div>
    {message && <div className="knowledge-status">{message}</div>}
    <div className="library-grid">{sources.map((item, index) => <article className="library-card" key={item.id}><div className={`library-icon ${['mint', 'blue', 'rose'][index % 3]}`}><BookOpen size={22} /></div><h3>{item.title}</h3><p>用于生成前检索与提示词增强，确保内容表达更加自然和有针对性。</p><div><span>{item.chunks} 个检索片段</span><small>{item.status === 'indexed' ? '已建立索引' : '索引失败'}</small></div></article>)}</div>
    <section className="knowledge-table">
      <div className="table-head"><h3>知识条目（{visibleItems.length}）</h3><button className="secondary" disabled={busy} onClick={reindex}><RefreshCw size={16} />重建书籍索引</button></div>
      {visibleItems.length ? visibleItems.map(item => <div className={`knowledge-row ${item.enabled ? '' : 'disabled'}`} key={item.id}><span className="file-icon"><BookOpen size={17} /></span><div><strong>{item.title}</strong><small>{item.category} · {item.enabled ? '已启用' : '已停用'}</small></div><span className="tag">{item.enabled ? '提示词增强' : '不参与检索'}</span><button className="icon-button" aria-label={`编辑 ${item.title}`} onClick={() => openEdit(item)}><ChevronRight size={17} /></button></div>) : <div className="knowledge-empty">没有符合条件的知识条目</div>}
    </section>
    {editing && <div className="knowledge-modal-backdrop" onMouseDown={() => !busy && setEditing(null)}>
      <section className="knowledge-modal" onMouseDown={event => event.stopPropagation()}>
        <div className="knowledge-modal-head"><div><span className="eyebrow">提示词增强条目</span><h3>{editing === 'new' ? '添加知识' : '编辑知识'}</h3></div><button className="icon-button" onClick={() => setEditing(null)} aria-label="关闭"><X size={17} /></button></div>
        <label className="field"><span>标题</span><input value={form.title} onChange={event => setForm({ ...form, title: event.target.value })} placeholder="例如：睡前故事的语气建议" /></label>
        <label className="field"><span>分类</span><input value={form.category} onChange={event => setForm({ ...form, category: event.target.value })} placeholder="例如：语言指南" /></label>
        <label className="field"><span>知识内容</span><textarea value={form.content} onChange={event => setForm({ ...form, content: event.target.value })} placeholder="这段内容会参与 BM25 检索并注入生成提示词" /></label>
        <label className="knowledge-toggle"><input type="checkbox" checked={form.enabled} onChange={event => setForm({ ...form, enabled: event.target.checked })} /><span>启用并参与提示词增强</span></label>
        <div className="knowledge-modal-actions">{editing !== 'new' && <button className="danger-button" disabled={busy} onClick={remove}><Trash2 size={16} />删除</button>}<span /><button className="secondary" disabled={busy} onClick={() => setEditing(null)}>取消</button><button className="primary" disabled={busy} onClick={save}>{busy ? '保存中...' : '保存知识'}</button></div>
      </section>
    </div>}
  </div>
}

function WorksView() {
  const [active, setActive] = useState(0)
  const [works, setWorks] = useState<DisplayWork[]>(demoWorks)
  const [email, setEmail] = useState('')
  const [sending, setSending] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    api.getWorks().then(items => {
      if (!items.length) return
      const loaded = items.map((item: Work) => ({
        ...item,
        date: new Date(item.createdAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }),
        duration: `${Math.floor(item.duration / 60).toString().padStart(2, '0')}:${Math.round(item.duration % 60).toString().padStart(2, '0')}`,
      }))
      setWorks(loaded)
      setEmail(loaded[0]?.sentTo || '')
    }).catch(() => {})
  }, [])

  async function resend() {
    const current = works[active]
    if (!current) return
    if (!email.trim()) {
      setMessage('请输入收件邮箱')
      return
    }
    setSending(true)
    setMessage('')
    try {
      await api.sendWork(current.id || '', email.trim())
      const sentAt = new Date().toISOString()
      setWorks(prev => prev.map((item, index) => index === active
        ? { ...item, sentTo: email.trim(), sentAt, status: '已发送' }
        : item))
      setMessage(`已发送至 ${email.trim()}`)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '发送失败')
    } finally {
      setSending(false)
    }
  }

  const current = works[active]
  const sentLabel = current?.sentTo
    ? `上次发送至 ${current.sentTo}${current.sentAt ? ` · ${new Date(current.sentAt).toLocaleString('zh-CN')}` : ''}`
    : '这件作品还没有发送过'

  return <div className="page-content">
    <div className="page-intro"><div><span className="eyebrow">家庭声音档案</span><h2>作品库</h2><p>随时回听、下载或再次发送每一次专属陪伴。</p></div><button className="primary"><Plus size={17} />制作新作品</button></div>
    <div className="stats-row"><div><strong>12</strong><span>全部作品</span></div><div><strong>1小时 18分</strong><span>陪伴总时长</span></div><div><strong>8</strong><span>已发送作品</span></div></div>
    <div className="works-layout"><div className="works-list">{works.map((work, index) => <button className={active === index ? 'active' : ''} key={work.title} onClick={() => setActive(index)}><span className="work-play"><Play size={16} fill="currentColor" /></span><div><strong>{work.title}</strong><small>{work.theme} · {work.date}</small></div><span>{work.duration}</span><em>{work.status}</em></button>)}</div><aside className="work-detail"><div className="detail-cover"><Music2 size={34} /><span>{current?.theme}</span><strong>{current?.title}</strong></div><audio className="result-audio" controls src={current?.audioUrl} /><dl><div><dt>宝宝</dt><dd>{current?.babyName || '小满'}</dd></div><div><dt>声音</dt><dd>{parentRoleLabel(current?.parentRole?.role ?? '', current?.parentRole?.custom ?? '')}的声音样本</dd></div><div><dt>背景音乐</dt><dd>{current?.track === 'moon' ? '月光摇篮' : current?.track}</dd></div><div><dt>生成模型</dt><dd>DeepSeek V4 Pro</dd></div></dl><div className="resend-block"><label className="field"><span>收件邮箱 <em>可改成新地址</em></span><input type="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="例如：family@qq.com" /></label><small className="resend-hint">{sentLabel}</small><button className="primary full-button" disabled={sending || !current} onClick={resend}>{sending ? <><span className="spinner" />发送中…</> : <><Mail size={17} />{current?.sentTo ? '再次发送到新邮箱' : '发送作品'}</>}</button>{message && <div className={`resend-status ${message.startsWith('已发送') ? 'success' : 'error'}`}>{message}</div>}</div></aside></div>
  </div>
}

function SettingsView() {
  const [health, setHealth] = useState<Awaited<ReturnType<typeof api.getHealth>> | null>(null)
  useEffect(() => { api.getHealth().then(setHealth).catch(() => {}) }, [])
  const settings = [
    { icon: Sparkles, title: 'DeepSeek V4 Pro', desc: '用于生成胎教文案与提示词增强', status: health?.services.deepseek.configured ? `已连接 · ${health.services.deepseek.model}` : '待配置 API Key' },
    { icon: Mic2, title: 'IndexTTS GPU', desc: 'WSL 本地语音合成服务', status: health?.services.indexTts.ready ? '已连接 · GPU 就绪' : '服务未就绪' },
    { icon: Music2, title: 'FFmpeg', desc: '人声与背景音乐混音输出', status: health?.services.ffmpeg.ready ? '已就绪 · 本地音乐' : '服务未就绪' },
    { icon: Mail, title: 'QQ 邮箱', desc: '将完成的作品发送给客户', status: health?.services.qqMail.configured ? `已配置 · ${health.services.qqMail.user}` : '等待发件邮箱地址' },
  ]
  return <div className="page-content narrow">
    <div className="page-intro"><div><span className="eyebrow">服务连接</span><h2>服务设置</h2><p>配置内容生成、声音合成与邮件发送服务。</p></div></div>
    {settings.map(item => <section className="setting-card" key={item.title}><div className="setting-icon"><item.icon size={21} /></div><div><h3>{item.title}</h3><p>{item.desc}</p></div><span>{item.status}</span><button className="secondary">配置</button></section>)}
  </div>
}

function App() {
  const [view, setView] = usePersistentState<View>('prenatal.ui.view', 'studio')
  const [mobileOpen, setMobileOpen] = useState(false)
  const titles = { studio: '制作台', library: '知识库', music: '音乐库', works: '作品库', settings: '服务设置' }
  return (
    <div className="app-shell">
      <Sidebar view={view} setView={setView} mobileOpen={mobileOpen} closeMobile={() => setMobileOpen(false)} />
      {mobileOpen && <button className="scrim" onClick={() => setMobileOpen(false)} aria-label="关闭菜单" />}
      <div className="app-main">
        <Topbar title={titles[view]} openMenu={() => setMobileOpen(true)} />
        <div hidden={view !== 'studio'}><StudioView /></div>
        {view === 'library' && <LibraryView />}
        {view === 'music' && <MusicView />}
        {view === 'works' && <WorksView />}
        {view === 'settings' && <SettingsView />}
      </div>
    </div>
  )
}

export default App
