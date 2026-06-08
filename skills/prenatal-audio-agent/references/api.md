# Lingya Agent API Reference

Default project: `F:\workspace\胎教\prenatal-studio`

Default API: `http://127.0.0.1:8787`

Default IndexTTS health endpoint: `http://127.0.0.1:8790/health`

## Services

- `GET /api/health`: DeepSeek, IndexTTS, FFmpeg, and QQ mail status.
- WSL TTS startup: `wsl -d Ubuntu -- systemctl --user restart indextts-api.service`
- API startup: run `node server/index.js` from the project directory.
- The CLI starts these services without starting Vite or opening a browser.

## Generation

- `POST /api/assets/audio`: multipart field `audio`.
- `POST /api/generations`: JSON fields:
  - `referenceAudioId`
  - `babyName`
  - `gestationalAge`
  - `theme`: `greeting`, `story`, `knowledge`, or `family`
  - `request`, `prompt`, `track`
  - `musicVolume`: `0..1`
  - `targetMinutes`: `1..5`
  - `speechSpeed`: `0.8..1.2`
  - `parentRole`: `{ "role": "爸爸|妈妈|其他家人", "custom": "" }`
  - `reviewScript`: boolean
- `GET /api/generations/:id`: job state. Terminal states: `review`, `complete`, `failed`.
- `POST /api/generations/:id/revise`:
  - `{ "feedback": "..." }` revises and stays in review.
  - `{ "script": "..." }` approves/replaces script and continues TTS.

## Resources

- `GET /api/music`: track list and preview/source URLs.
- `GET /api/works`: completed works.
- `POST /api/works/:id/send`: `{ "email": "..." }`.
- `POST /api/knowledge/reindex`: rebuild BM25 index.

## Troubleshooting

- API unavailable: run CLI `status --start`.
- IndexTTS unavailable after startup: inspect `wsl -d Ubuntu -- systemctl --user status indextts-api.service`.
- Generation may take several minutes. Keep polling; do not submit duplicate jobs.
- A `review` job is intentionally paused and needs `approve` or `revise`.
