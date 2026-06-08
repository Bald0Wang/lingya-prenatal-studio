# 聆芽胎教声音工作室

聆芽胎教声音系统，帮宝爸宝妈制作真正属于自己宝宝的胎教音频。

React + Express 胎教音频制作应用。后端串联知识库、DeepSeek 文案生成、WSL GPU IndexTTS、FFmpeg 混音、作品存储和 QQ 邮箱发送。

## 已实现流程

1. 上传客户参考音频。
2. 结合宝宝信息和知识库生成胎教文案；未配置 DeepSeek 时使用本地安全文案。
3. 调用 WSL 中常驻的 IndexTTS GPU 服务克隆声音。
4. 使用 FFmpeg 混合人声和舒缓背景声。
5. 保存作品，支持网页回听和下载。
6. 配置 QQ 邮箱授权码后，将 MP3 作为附件发送。

## 持久化

- 制作台草稿、参考音频、当前页面、当前任务和生成结果保存在浏览器本地存储，刷新页面后自动恢复。
- 作品、任务、知识条目和知识库索引保存在 `storage/`。
- 后端启动时会重新将未完成任务加入生成队列。
- 制作台在切换到其他页面时保持挂载并持续轮询；丢失本地任务 ID 时会从后端重新接管最近的进行中任务。
- 完成作品后点击“开始制作新作品”可清除当前任务状态并保留常用制作参数。

## 环境配置

复制 `.env.example` 为 `.env`，按需填写：

```env
DEEPSEEK_API_KEY=
DEEPSEEK_BASE_URL=https://api.deepseek.com
DEEPSEEK_MODEL=deepseek-v4-pro
DEEPSEEK_REASONING_EFFORT=high

QQ_MAIL_USER=
QQ_MAIL_AUTH_CODE=

WSL_DISTRO=Ubuntu
INDEXTTS_API_URL=http://127.0.0.1:8790
KNOWLEDGE_DIR=../knowledge
MUSIC_DIR=../music
```

`QQ_MAIL_AUTH_CODE` 是 QQ 邮箱 SMTP 授权码，不是 QQ 登录密码。

启动时会自动扫描 `knowledge` 文件夹中的 PDF，抽取文本并生成本地分块索引。生成文案时使用 BM25 检索最相关的片段，中文采用双字词元、英文采用单词词元，并使用文档长度归一化。可通过 `POST /api/knowledge/reindex` 手动重建索引。

`music` 文件夹中的长音频会经过静音与自然停顿分析，优先在停顿处切成约 4–6 分钟的片段；缺少明显停顿时按 5 分钟回退切分，并为每段添加淡入淡出。每首音乐的切片和 `analysis.json` 保存在 `storage/music-segments/<track-id>/`。

生成作品时会从所选音乐的切片文件夹随机选择一个乐段，并将片段文件名记录到作品元数据中。

制作台可在生成前点击音乐左侧播放按钮预览代表性切片，预览播放 30 秒后自动停止。

```bash
npm run music:analyze
```

## 启动 WSL GPU TTS

项目包含 `indextts-api.service` 服务模板。当前机器已安装为 WSL 用户服务，可执行：

```bash
wsl -d Ubuntu -- systemctl --user restart indextts-api.service
wsl -d Ubuntu -- systemctl --user status indextts-api.service
```

检查服务：

```powershell
Invoke-RestMethod http://127.0.0.1:8790/health
```

## 开发运行

```bash
npm install
npm run dev:all
```

- 前端：`http://127.0.0.1:5173`
- 后端：`http://127.0.0.1:8787`
- TTS：`http://127.0.0.1:8790`

## 生产运行

```bash
npm run build
npm start
```

构建后 Express 会同时托管 API、音频和 React 页面，访问 `http://127.0.0.1:8787`。

## Agent Skill 用法

项目内置 `skills/prenatal-audio-agent`，适合不打开 React 前端、直接通过 Agent 或命令行调用胎教音频制作流程。

安装到本机 Codex Skills：

```powershell
Copy-Item -Recurse -Force .\skills\prenatal-audio-agent "$env:USERPROFILE\.codex\skills\prenatal-audio-agent"
```

检查并按需启动后端 API 与 WSL IndexTTS（不会启动 React 前端）：

```powershell
python .\skills\prenatal-audio-agent\scripts\prenatal_cli.py status --start
```

查看音乐库并生成音频：

```powershell
python .\skills\prenatal-audio-agent\scripts\prenatal_cli.py music

python .\skills\prenatal-audio-agent\scripts\prenatal_cli.py generate `
  --reference "F:\voices\爸爸.wav" `
  --baby "乐之" `
  --role dad `
  --stage "孕 30 周" `
  --theme story `
  --request "讲一个温柔安静的月亮故事" `
  --track sleep `
  --minutes 2 `
  --speed 0.95
```

需要先审核文案时为 `generate` 增加 `--review`。邮件发送不会自动执行，确认作品后显式调用：

```powershell
python .\skills\prenatal-audio-agent\scripts\prenatal_cli.py send WORK_ID --email family@qq.com
```

完整命令与参数可执行 `python .\skills\prenatal-audio-agent\scripts\prenatal_cli.py --help` 查看。

## API

```text
GET  /api/health                    检查实际服务状态
POST /api/assets/audio              上传客户参考音频
POST /api/generations               创建生成任务
GET  /api/generations/:id           查询生成进度
GET  /api/works                     获取作品列表
POST /api/works/:id/send            使用 QQ 邮箱发送作品
GET  /api/knowledge                 获取知识库条目
POST /api/knowledge                 创建知识库条目
GET  /api/knowledge/sources         获取书籍索引状态
POST /api/knowledge/reindex         重建书籍索引
GET  /api/music                     获取本地音乐列表
POST /api/music/analyze             分析并重新切分本地音乐
```

运行检查：

```bash
npm run lint
npm run build
```
