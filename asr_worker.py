# asr_worker.py — reads raw PCM from stdin (already decoded by Node.js), outputs transcription
import sys
import numpy as np
from qwen_asr import Qwen3ASRModel

model = Qwen3ASRModel.from_pretrained('Qwen/Qwen3-ASR-0.6B', device_map='cuda')

def main():
    raw = sys.stdin.buffer.read()
    if not raw or len(raw) < 640:
        sys.exit(0)

    # Node sends decoded PCM int16 stereo 48khz
    samples = np.frombuffer(raw, dtype=np.int16)

    # stereo -> mono
    if len(samples) % 2 == 0:
        samples = samples.reshape(-1, 2).mean(axis=1).astype(np.int16)

    # downsample 48k -> 16k
    samples = samples[::3]

    audio = samples.astype(np.float32) / 32768.0

    if len(audio) < 3200:  # less than 200ms
        sys.exit(0)

    results = model.transcribe(audio, sampling_rate=16000)
    text = results[0].text.strip() if results else ''
    print(text, end='')

if __name__ == '__main__':
    main()