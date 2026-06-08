import json
import os
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from indextts.infer_v2 import IndexTTS2


MODEL_DIR = Path(os.environ.get("INDEXTTS_MODEL_DIR", "/home/pipi/index-tts/checkpoints"))
PORT = int(os.environ.get("INDEXTTS_API_PORT", "8790"))
lock = threading.Lock()
tts = None
load_error = None


def load_model():
    global tts, load_error
    try:
        tts = IndexTTS2(
            cfg_path=str(MODEL_DIR / "config.yaml"),
            model_dir=str(MODEL_DIR),
            use_fp16=True,
            use_cuda_kernel=False,
            use_deepspeed=False,
        )
    except Exception as exc:
        load_error = str(exc)
        raise


class Handler(BaseHTTPRequestHandler):
    def send_json(self, status, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        try:
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError):
            print("client disconnected before response was delivered", flush=True)

    def do_GET(self):
        if self.path == "/health":
            self.send_json(200 if tts else 503, {"ok": bool(tts), "loading": tts is None and load_error is None, "error": load_error})
        else:
            self.send_json(404, {"error": "not found"})

    def do_POST(self):
        if self.path != "/synthesize":
            return self.send_json(404, {"error": "not found"})
        if not tts:
            return self.send_json(503, {"error": load_error or "model is loading"})
        try:
            size = int(self.headers.get("Content-Length", "0"))
            data = json.loads(self.rfile.read(size).decode("utf-8"))
            reference = data["reference"]
            text = data["text"]
            output = data["output"]
            output_path = Path(output)
            done_path = Path(f"{output}.done")
            output_path.parent.mkdir(parents=True, exist_ok=True)
            with lock:
                if output_path.exists() and done_path.exists() and output_path.stat().st_size > 1024:
                    return self.send_json(200, {"ok": True, "output": output, "reused": True})
                tts.infer(spk_audio_prompt=reference, text=text, output_path=output, verbose=False)
                done_path.write_text("complete", encoding="utf-8")
            self.send_json(200, {"ok": True, "output": output})
        except Exception as exc:
            self.send_json(500, {"error": str(exc)})

    def log_message(self, format, *args):
        print(format % args, flush=True)


load_model()
ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
