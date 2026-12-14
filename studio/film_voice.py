"""Local-only narration worker. One ONNX session per requested batch."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import wave

RATE = 24000
root = Path(sys.argv[1])
request = json.load(sys.stdin)
voice = request["voice"]
if voice == "mac":
    if not shutil.which("ffmpeg"):
        sys.exit(1)
    if not sys.argv[2]:
        names = subprocess.check_output(["/usr/bin/say", "-v", "?"], timeout=6)
        sys.exit(0 if b"Samantha " in names else 1)
else:
    os.environ["OMP_NUM_THREADS"] = "4"
    import numpy as np
    import onnxruntime as ort
    from kokoro_onnx import Kokoro

    if not sys.argv[2]:
        sys.exit(0)
    options = ort.SessionOptions()
    options.intra_op_num_threads = 4
    options.inter_op_num_threads = 1
    session = ort.InferenceSession(
        str(root / "kokoro-v1.0.fp16.onnx"), sess_options=options,
        providers=["CPUExecutionProvider"],
    )
    model = Kokoro.from_session(session, str(root / "voices-v1.0.bin"))

out = Path(sys.argv[2])
speed = request["speed"]


def mac_audio(text):
    source = out / "line.aiff"
    # Keep narration data out of argv and disable embedded Apple speech commands.
    subprocess.run(
        ["/usr/bin/say", "-v", "Samantha", "-r", str(round(166*speed)), "-o", str(source)],
        input=text.replace("[", "").replace("]", "").encode("utf-8"),
        timeout=60, check=True,
    )
    pcm = subprocess.check_output(
        ["ffmpeg", "-v", "error", "-i", str(source), "-ac", "1", "-ar", str(RATE),
         "-f", "s16le", "pipe:1"], timeout=30,
    )
    source.unlink()
    return pcm


def kokoro_audio(text):
    samples, rate = model.create(text, voice=voice, speed=speed,
                                 lang="en-gb" if voice.startswith("b") else "en-us")
    if rate != RATE or not np.isfinite(samples).all():
        sys.exit(2)
    return (np.clip(samples, -1, 1)*32767).astype("<i2").tobytes()


for line in request["lines"]:
    pcm = (mac_audio if voice == "mac" else kokoro_audio)(line["text"])
    if len(pcm) < RATE // 10 or not any(pcm):
        sys.exit(2)
    with wave.open(str(out / f"{line['index']}.wav"), "wb") as wav:
        wav.setparams((1, 2, RATE, 0, "NONE", "not compressed"))
        wav.writeframes(pcm)
