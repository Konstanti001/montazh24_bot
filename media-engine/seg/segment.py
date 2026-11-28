"""Person mask for background effects.

Reads a video with FFmpeg, runs MediaPipe's selfie segmenter (LiteRT, CPU) on every frame
and writes a grayscale mask video (white = person) of the same length at 30 fps.
Usage: python3 segment.py <source> <mask-out.mkv> <model.tflite>
"""
import subprocess
import sys

import numpy as np
from ai_edge_litert.interpreter import Interpreter

S = 256          # model input size
FPS = 30
SMOOTH = 0.5     # share of the previous mask kept, against flicker


def main(src: str, out: str, model: str) -> None:
    it = Interpreter(model_path=model, num_threads=2)
    it.allocate_tensors()
    inp = it.get_input_details()[0]["index"]
    outp = it.get_output_details()[0]["index"]

    dec = subprocess.Popen(
        ["ffmpeg", "-hide_banner", "-loglevel", "error", "-i", src, "-an",
         "-vf", f"fps={FPS},scale={S}:{S}:flags=area", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
        stdout=subprocess.PIPE)
    enc = subprocess.Popen(
        ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "gray",
         "-s", f"{S}x{S}", "-r", str(FPS), "-i", "-", "-c:v", "ffv1", out],
        stdin=subprocess.PIPE)

    prev = None
    frame_bytes = S * S * 3
    n = 0
    while True:
        buf = dec.stdout.read(frame_bytes)
        if len(buf) < frame_bytes:
            break
        x = np.frombuffer(buf, np.uint8).reshape(1, S, S, 3).astype(np.float32) / 255.0
        it.set_tensor(inp, x)
        it.invoke()
        m = it.get_tensor(outp)[0, :, :, 0]
        if prev is not None:
            m = SMOOTH * prev + (1 - SMOOTH) * m
        prev = m
        enc.stdin.write((np.clip(m, 0, 1) * 255).astype(np.uint8).tobytes())
        n += 1

    enc.stdin.close()
    if dec.wait() != 0 or enc.wait() != 0 or n == 0:
        sys.exit("segmentation failed")
    print(n)


if __name__ == "__main__":
    main(*sys.argv[1:4])
