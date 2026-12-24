"""Speaks a text with Kokoro-82M, a free voice (Apache 2.0): text on stdin, the sound to argv[1],
and on stdout one JSON object with every piece the voice was given and when it says it.

    python speak_kokoro.py out.wav am_michael 1.1 < text

docs/video.md says how to install it. It reads nothing but its own model.
"""

import json
import sys

import numpy as np
import soundfile
from kokoro import KPipeline

RATE = 24_000

out, voice, speed = sys.argv[1], sys.argv[2], float(sys.argv[3])
text = sys.stdin.read()
pipeline = KPipeline(lang_code=voice[0], repo_id="hexgrad/Kokoro-82M")
pieces, sound, at = [], [], 0.0
for result in pipeline(text, voice=voice, speed=speed):
    audio = result.audio.numpy()
    for token in result.tokens or []:
        start, end = token.start_ts, token.end_ts
        pieces.append(
            {
                "text": token.text,
                "space": bool(token.whitespace),
                "start": None if start is None else at + start,
                "end": None if end is None else at + end,
            }
        )
    if pieces:
        # Where one run of text ends and the next begins there is always a space.
        pieces[-1]["space"] = True
    sound.append(audio)
    at += len(audio) / RATE
soundfile.write(out, np.concatenate(sound), RATE)
json.dump({"seconds": at, "pieces": pieces}, sys.stdout)
