import argparse
from pathlib import Path

from indextts.infer_v2 import IndexTTS2


parser = argparse.ArgumentParser()
parser.add_argument("--model-dir", required=True)
parser.add_argument("--reference", required=True)
parser.add_argument("--text-file", required=True)
parser.add_argument("--output", required=True)
args = parser.parse_args()

model_dir = Path(args.model_dir)
text = Path(args.text_file).read_text(encoding="utf-8").strip()
Path(args.output).parent.mkdir(parents=True, exist_ok=True)

tts = IndexTTS2(
    cfg_path=str(model_dir / "config.yaml"),
    model_dir=str(model_dir),
    use_fp16=True,
    use_cuda_kernel=False,
    use_deepspeed=False,
)
tts.infer(
    spk_audio_prompt=args.reference,
    text=text,
    output_path=args.output,
    verbose=False,
)
