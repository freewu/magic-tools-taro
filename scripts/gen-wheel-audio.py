#!/usr/bin/env python3
"""生成抽奖转盘的音效（src/static/audio/tick.wav、win.wav）。

只用标准库，不依赖任何素材：两个音都是正弦叠加 + 淡入淡出包络，22050Hz / 16bit / 单声道
（和摩斯码的 dot / dah 保持一致，小程序 InnerAudioContext 对各端的解码最稳）。

    python3 scripts/gen-wheel-audio.py

- tick.wav：约 30ms 的「哒」，1800Hz→900Hz 快速下滑，指数衰减包络，用于指针划过扇区；
- win.wav ：约 0.78s 的上行琶音（C5-E5-G5-C6），每音 160ms 交叠，用于中奖。

改完参数重跑即可；两个 wav 都是静态资源（config/index.ts 里 mediaUrlLoaderOption limit: true），
不要内联成 base64——小程序只认文件路径。
"""

import math
import os
import struct
import wave

RATE = 22050
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, 'src', 'static', 'audio')


def envelope(index, total, attack=0.008, release=0.55):
    """线性淡入 + 指数淡出：避免咔哒声，也让声音自然地收住。"""
    attack_frames = max(1, int(total * attack))
    if index < attack_frames:
        return index / attack_frames
    tail = (index - attack_frames) / max(1, total - attack_frames)
    return math.exp(-tail / release) * (1.0 - tail)


def render(frames, tone):
    """frames 个采样，tone(i, t) 返回 [-1, 1] 的波形。"""
    out = []
    for i in range(frames):
        t = i / RATE
        value = tone(i, t)
        value = max(-1.0, min(1.0, value))
        out.append(int(value * 32000))
    return out


def write_wav(name, samples):
    path = os.path.join(OUT_DIR, name)
    os.makedirs(OUT_DIR, exist_ok=True)
    with wave.open(path, 'wb') as fp:
        fp.setnchannels(1)
        fp.setsampwidth(2)
        fp.setframerate(RATE)
        fp.writeframes(b''.join(struct.pack('<h', s) for s in samples))
    return path


def make_tick():
    """指针划过扇区：短促下滑的「哒」，约 30ms。"""
    frames = int(RATE * 0.030)

    def tone(i, t):
        # 1800Hz → 900Hz 线性下滑，听起来像塑料拨片敲一下
        freq = 1800.0 - 900.0 * (i / frames)
        return 0.75 * math.sin(2 * math.pi * freq * t) * envelope(i, frames, 0.1, 0.35)

    return render(frames, tone)


def make_win():
    """中奖：C5-E5-G5-C6 上行琶音，每音 160ms，尾音拖长一点。"""
    notes = [523.25, 659.25, 783.99, 1046.50]
    step = int(RATE * 0.16)
    frames = step * len(notes) + int(RATE * 0.22)

    def tone(i, t):
        value = 0.0
        for k, freq in enumerate(notes):
            start = k * step
            if i < start:
                continue
            local = i - start
            span = frames - start
            # 每个音自己的包络，基波 + 一点三次谐波让声音更亮
            amp = envelope(local, span, 0.02, 0.45)
            phase = 2 * math.pi * freq * (local / RATE)
            value += amp * (math.sin(phase) + 0.25 * math.sin(3 * phase)) * 0.5
        return value

    return render(frames, tone)


if __name__ == '__main__':
    for name, samples in (('tick.wav', make_tick()), ('win.wav', make_win())):
        path = write_wav(name, samples)
        size = os.path.getsize(path)
        print(f'{os.path.relpath(path, ROOT)}: {len(samples) / RATE:.2f}s, {size} bytes')
