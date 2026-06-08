#!/usr/bin/env python3
"""Agent CLI for the local Lingya prenatal audio system."""

import argparse
import json
import mimetypes
import os
from pathlib import Path
import subprocess
import sys
import time
import urllib.error
import urllib.request
import uuid


if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")


DEFAULT_ROOT = Path(os.environ.get("PRENATAL_STUDIO_ROOT", r"F:\workspace\胎教\prenatal-studio"))
DEFAULT_API = os.environ.get("PRENATAL_API_URL", "http://127.0.0.1:8787").rstrip("/")
TERMINAL = {"review", "complete", "failed"}


class ApiError(RuntimeError):
    pass


def emit(value):
    print(json.dumps(value, ensure_ascii=False, indent=2))


def request_json(api, method, route, payload=None, timeout=30):
    data = None
    headers = {"Accept": "application/json"}
    if payload is not None:
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        headers["Content-Type"] = "application/json; charset=utf-8"
    req = urllib.request.Request(f"{api}{route}", data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as response:
            return json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as error:
        detail = error.read().decode("utf-8", errors="replace")
        try:
            detail = json.loads(detail).get("error", detail)
        except json.JSONDecodeError:
            pass
        raise ApiError(f"HTTP {error.code}: {detail}") from error
    except urllib.error.URLError as error:
        raise ApiError(f"Cannot reach {api}: {error.reason}") from error


def upload_file(api, route, file_path, field="audio"):
    path = Path(file_path).expanduser().resolve()
    if not path.is_file():
        raise ApiError(f"File not found: {path}")
    boundary = f"----prenatal-{uuid.uuid4().hex}"
    name = path.name
    mime = mimetypes.guess_type(name)[0] or "application/octet-stream"
    prefix = (
        f"--{boundary}\r\n"
        f'Content-Disposition: form-data; name="{field}"; filename="{name}"\r\n'
        f"Content-Type: {mime}\r\n\r\n"
    ).encode("utf-8")
    body = prefix + path.read_bytes() + f"\r\n--{boundary}--\r\n".encode("ascii")
    req = urllib.request.Request(
        f"{api}{route}",
        data=body,
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}", "Accept": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=120) as response:
            return json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as error:
        raise ApiError(error.read().decode("utf-8", errors="replace")) from error


def api_ready(api):
    try:
        return request_json(api, "GET", "/api/health", timeout=4)
    except ApiError:
        return None


def start_services(api, project_root, wait=90):
    health = api_ready(api)
    if health and health.get("services", {}).get("indexTts", {}).get("ready"):
        return health

    subprocess.run(
        ["wsl", "-d", "Ubuntu", "--", "systemctl", "--user", "restart", "indextts-api.service"],
        check=False,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    if not health:
        project_root = Path(project_root).resolve()
        if not (project_root / "server" / "index.js").is_file():
            raise ApiError(f"Project not found: {project_root}")
        out = open(project_root / "api.out.log", "ab")
        err = open(project_root / "api.err.log", "ab")
        flags = 0
        if os.name == "nt":
            flags = subprocess.CREATE_NO_WINDOW | subprocess.DETACHED_PROCESS
        subprocess.Popen(
            ["node", "server/index.js"],
            cwd=project_root,
            stdout=out,
            stderr=err,
            creationflags=flags,
            close_fds=True,
        )

    deadline = time.time() + wait
    while time.time() < deadline:
        health = api_ready(api)
        if health and health.get("services", {}).get("indexTts", {}).get("ready"):
            return health
        time.sleep(2)
    raise ApiError("Services did not become ready before timeout")


def ensure(api, root, allow_start=True):
    health = api_ready(api)
    if health and health.get("services", {}).get("indexTts", {}).get("ready"):
        return health
    if not allow_start:
        raise ApiError("Services are not ready. Run status --start.")
    return start_services(api, root)


def follow_job(api, job_id, timeout):
    deadline = time.time() + timeout
    previous = None
    while time.time() < deadline:
        job = request_json(api, "GET", f"/api/generations/{job_id}", timeout=30)
        marker = (job.get("status"), job.get("progress"), job.get("message"))
        if marker != previous:
            print(f"[{job.get('progress', 0)}%] {job.get('status')}: {job.get('message', '')}", file=sys.stderr)
            previous = marker
        if job.get("status") in TERMINAL:
            return job
        time.sleep(2)
    raise ApiError(f"Timed out waiting for job {job_id}")


def resolve_track(api, query):
    tracks = request_json(api, "GET", "/api/music")
    if not tracks:
        raise ApiError("Music library is empty")
    if not query:
        analyzed = [item for item in tracks if item.get("analyzed")]
        return (analyzed or tracks)[0]["id"]
    needle = query.casefold()
    matches = [
        item for item in tracks
        if needle == str(item.get("id", "")).casefold()
        or needle in str(item.get("title", "")).casefold()
        or needle in str(item.get("originalName", "")).casefold()
    ]
    if len(matches) != 1:
        raise ApiError(f"Track query matched {len(matches)} items; run music and use an exact id")
    return matches[0]["id"]


def normalize_role(value, custom=""):
    aliases = {
        "爸爸": "爸爸", "爸": "爸爸", "father": "爸爸", "dad": "爸爸", "papa": "爸爸",
        "妈妈": "妈妈", "妈": "妈妈", "mother": "妈妈", "mom": "妈妈", "mama": "妈妈",
        "其他家人": "其他家人", "other": "其他家人", "family": "其他家人", "relative": "其他家人",
    }
    role = aliases.get(str(value).strip().casefold())
    if not role:
        raise ApiError("--role must be 爸爸/妈妈/其他家人 or dad/mom/other")
    custom = custom.strip() if role == "其他家人" else ""
    if role == "其他家人" and not custom:
        raise ApiError("--custom-role is required when role is 其他家人/other")
    return role, custom


def normalize_theme(value):
    aliases = {
        "greeting": "greeting", "morning": "greeting", "早安": "greeting",
        "story": "story", "sleep": "story", "睡前故事": "story", "故事": "story",
        "knowledge": "knowledge", "nature": "knowledge", "启蒙": "knowledge",
        "family": "family", "blessing": "family", "寄语": "family",
    }
    theme = aliases.get(str(value).strip().casefold())
    if not theme:
        raise ApiError("--theme must be greeting/story/knowledge/family")
    return theme


def cmd_status(args):
    health = start_services(args.api, args.project_root) if args.start else api_ready(args.api)
    emit(health or {"ok": False, "error": "API unavailable"})


def cmd_music(args):
    ensure(args.api, args.project_root, not args.no_start)
    emit(request_json(args.api, "GET", "/api/music"))


def cmd_works(args):
    ensure(args.api, args.project_root, not args.no_start)
    emit(request_json(args.api, "GET", "/api/works"))


def cmd_job(args):
    ensure(args.api, args.project_root, not args.no_start)
    emit(request_json(args.api, "GET", f"/api/generations/{args.job_id}"))


def cmd_generate(args):
    ensure(args.api, args.project_root, not args.no_start)
    uploaded = upload_file(args.api, "/api/assets/audio", args.reference)
    role, custom = normalize_role(args.role, args.custom_role)
    track = resolve_track(args.api, args.track)
    payload = {
        "referenceAudioId": uploaded["id"],
        "babyName": args.baby,
        "gestationalAge": args.stage,
        "theme": normalize_theme(args.theme),
        "request": args.request,
        "prompt": args.prompt,
        "track": track,
        "musicVolume": args.music_volume,
        "targetMinutes": args.minutes,
        "speechSpeed": args.speed,
        "parentRole": {"role": role, "custom": custom},
        "reviewScript": args.review,
    }
    job = request_json(args.api, "POST", "/api/generations", payload)
    print(f"Created job {job['id']}", file=sys.stderr)
    result = follow_job(args.api, job["id"], args.timeout)
    if result.get("status") == "complete" and args.email:
        request_json(args.api, "POST", f"/api/works/{result['workId']}/send", {"email": args.email}, timeout=120)
        result["sentTo"] = args.email
    emit(result)


def cmd_revise(args):
    ensure(args.api, args.project_root, not args.no_start)
    if args.feedback:
        result = request_json(args.api, "POST", f"/api/generations/{args.job_id}/revise", {"feedback": args.feedback}, timeout=180)
        emit(result)
        return
    script = Path(args.script_file).read_text(encoding="utf-8")
    request_json(args.api, "POST", f"/api/generations/{args.job_id}/revise", {"script": script}, timeout=60)
    emit(follow_job(args.api, args.job_id, args.timeout))


def cmd_approve(args):
    ensure(args.api, args.project_root, not args.no_start)
    job = request_json(args.api, "GET", f"/api/generations/{args.job_id}")
    if not job.get("script"):
        raise ApiError("Job has no script to approve")
    request_json(args.api, "POST", f"/api/generations/{args.job_id}/revise", {"script": job["script"]}, timeout=60)
    emit(follow_job(args.api, args.job_id, args.timeout))


def cmd_send(args):
    ensure(args.api, args.project_root, not args.no_start)
    emit(request_json(args.api, "POST", f"/api/works/{args.work_id}/send", {"email": args.email}, timeout=120))


def cmd_reindex(args):
    ensure(args.api, args.project_root, not args.no_start)
    emit(request_json(args.api, "POST", "/api/knowledge/reindex", timeout=300))


def parser():
    common = argparse.ArgumentParser(add_help=False)
    common.add_argument("--api", default=DEFAULT_API)
    common.add_argument("--project-root", default=str(DEFAULT_ROOT))
    common.add_argument("--no-start", action="store_true", help="Fail instead of starting required services")

    root = argparse.ArgumentParser(description="Operate Lingya prenatal audio without opening the frontend")
    commands = root.add_subparsers(dest="command", required=True)

    status = commands.add_parser("status", parents=[common])
    status.add_argument("--start", action="store_true")
    status.set_defaults(func=cmd_status)

    for name, func in (("music", cmd_music), ("works", cmd_works), ("reindex", cmd_reindex)):
        sub = commands.add_parser(name, parents=[common])
        sub.set_defaults(func=func)

    job = commands.add_parser("job", parents=[common])
    job.add_argument("job_id")
    job.set_defaults(func=cmd_job)

    generate = commands.add_parser("generate", parents=[common])
    generate.add_argument("--reference", required=True)
    generate.add_argument("--baby", required=True)
    generate.add_argument("--role", required=True, help="爸爸/妈妈/其他家人 or dad/mom/other")
    generate.add_argument("--custom-role", default="")
    generate.add_argument("--stage", default="孕 26 周")
    generate.add_argument("--theme", default="story")
    generate.add_argument("--request", default="")
    generate.add_argument("--prompt", default="")
    generate.add_argument("--track", default="")
    generate.add_argument("--music-volume", type=float, default=0.32)
    generate.add_argument("--minutes", type=int, choices=range(1, 6), default=3)
    generate.add_argument("--speed", type=float, choices=[0.8, 0.85, 0.9, 0.95, 1.0, 1.05, 1.1, 1.15, 1.2], default=1.0)
    generate.add_argument("--review", action="store_true")
    generate.add_argument("--email", default="")
    generate.add_argument("--timeout", type=int, default=3600)
    generate.set_defaults(func=cmd_generate)

    revise = commands.add_parser("revise", parents=[common])
    revise.add_argument("job_id")
    choice = revise.add_mutually_exclusive_group(required=True)
    choice.add_argument("--feedback")
    choice.add_argument("--script-file")
    revise.add_argument("--timeout", type=int, default=3600)
    revise.set_defaults(func=cmd_revise)

    approve = commands.add_parser("approve", parents=[common])
    approve.add_argument("job_id")
    approve.add_argument("--timeout", type=int, default=3600)
    approve.set_defaults(func=cmd_approve)

    send = commands.add_parser("send", parents=[common])
    send.add_argument("work_id")
    send.add_argument("--email", required=True)
    send.set_defaults(func=cmd_send)
    return root


def main():
    args = parser().parse_args()
    try:
        args.func(args)
    except (ApiError, OSError, ValueError) as error:
        emit({"ok": False, "error": str(error)})
        raise SystemExit(1)


if __name__ == "__main__":
    main()
