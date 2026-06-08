---
name: prenatal-audio-agent
description: Operate the local Lingya prenatal audio system without opening its React UI. Use when a user asks an agent to generate prenatal education audio from a family voice sample, choose background music, review or revise a generated script, track a generation job, list or send completed works, inspect services, or rebuild the prenatal knowledge index.
---

# Prenatal Audio Agent

Use the bundled CLI to operate the existing local system. Do not start the React/Vite frontend.

## Core Workflow

1. Collect required generation inputs:
   - Reference voice file path
   - Baby name
   - Speaker role: `爸爸`, `妈妈`, or `其他家人` plus a custom role
2. Ask only for missing choices that materially affect the result. Reasonable defaults:
   - Gestational stage: `孕 26 周`
   - Theme: `story`
   - Duration: `3` minutes
   - Speech speed: `1.0`
   - Music volume: `0.32`
3. Run `status --start` before the first operation. This starts only the WSL IndexTTS service and Express API when needed.
4. Use `music` to discover track IDs when the user wants a specific background.
5. Run `generate`. It uploads the reference voice, creates the job, and follows it until completion or script review.
6. If generation stops at `review`, show the script to the user. Use `revise --feedback` for AI revision or `approve` to continue.
7. Send email only when the user explicitly requested sending to that address.

## CLI

Run from any directory:

```powershell
python "C:\Users\pipi\.codex\skills\prenatal-audio-agent\scripts\prenatal_cli.py" status --start
```

Generate a completed work:

```powershell
python "C:\Users\pipi\.codex\skills\prenatal-audio-agent\scripts\prenatal_cli.py" generate `
  --reference "F:\voices\爸爸.wav" --baby "乐之" --role "爸爸" `
  --stage "孕 30 周" --theme story --request "讲一个月亮故事" `
  --track moon --minutes 2 --speed 0.95
```

Generate with script review:

```powershell
python "C:\Users\pipi\.codex\skills\prenatal-audio-agent\scripts\prenatal_cli.py" generate `
  --reference "F:\voices\妈妈.wav" --baby "小满" --role "妈妈" --review
```

Common commands:

```powershell
python "... prenatal_cli.py" music
python "... prenatal_cli.py" works
python "... prenatal_cli.py" job JOB_ID
python "... prenatal_cli.py" revise JOB_ID --feedback "缩短一些，更像爸爸自然说话"
python "... prenatal_cli.py" approve JOB_ID
python "... prenatal_cli.py" send WORK_ID --email "family@qq.com"
python "... prenatal_cli.py" reindex
```

All commands print UTF-8 JSON to stdout. Progress messages go to stderr.

## Safety

- Treat reference voice recordings as personal data. Upload only a file the user explicitly selected for this task.
- Email sending is an external side effect. Send only when explicitly requested; otherwise return the completed work and audio URL.
- Never print `.env`, API keys, QQ authorization codes, or SMTP credentials.
- Do not delete music or knowledge through this skill.
- Do not claim completion until the job status is `complete`.

## Result Reporting

Report the job ID while generation is running. On completion, report:

- Work ID and title
- Audio URL and duration
- Speaker role, theme, and selected track
- Whether email was sent

For endpoint details and troubleshooting, read [references/api.md](references/api.md).
