"""Montage local, sans modèle. Tous les temps enregistrés sont en secondes source."""

from pathlib import Path
import base64, json, os, subprocess as sp, tempfile, time, uuid, wave
import cv2
import numpy as np
from fractions import Fraction
import sys

ROOT = Path(__file__).resolve().parent
for d in ("projets", "exports", "medias", "tests"):
    (ROOT / d).mkdir(exist_ok=True)
cv2.setNumThreads(2)


def run(*a):
    kwargs = {"creationflags": sp.CREATE_NO_WINDOW} if sys.platform == "win32" else {}
    return sp.check_output(list(map(str, a)), stderr=sp.PIPE, **kwargs)


def probe(path):
    data = json.loads(
        run(
            "ffprobe",
            "-v",
            "error",
            "-show_streams",
            "-show_format",
            "-of",
            "json",
            path,
        )
    )
    v = next(x for x in data["streams"] if x["codec_type"] == "video")
    fps = float(
        Fraction(
            v["avg_frame_rate"] if v["avg_frame_rate"] != "0/0" else v["r_frame_rate"]
        )
    )
    rot = next(
        (x.get("rotation", 0) for x in v.get("side_data_list", []) if "rotation" in x),
        0,
    )
    w, h = v["width"], v["height"]
    if rot % 180:
        w, h = h, w
    return dict(
        w=w,
        h=h,
        fps=fps,
        duration=float(v.get("duration") or data["format"]["duration"]),
        audio=any(x["codec_type"] == "audio" for x in data["streams"]),
    )


def atomic(path, data):
    temp = path.with_suffix("." + uuid.uuid4().hex + ".tmp")
    temp.write_bytes(data)
    os.replace(temp, path)


def audio(src, info, start, frames, events, fps, folder, voices):
    # Decode once, stream bounded blocks; do not hold a full audio track in RAM.
    pcm = folder / "audio.wav"
    proc = None
    if info["audio"] and frames > 0:
        proc = sp.Popen(
            [
                "ffmpeg",
                "-v",
                "error",
                "-ss",
                str(start),
                "-i",
                str(src),
                "-vn",
                "-t",
                str(frames / fps + 0.1),
                "-f",
                "s16le",
                "-ac",
                "2",
                "-ar",
                "48000",
                "-",
            ],
            stdout=sp.PIPE,
            creationflags=0x08000000,
        )
    try:
        with wave.open(str(pcm), "wb") as out:
            out.setparams((2, 2, 48000, 0, "NONE", ""))

            def block(n, stream=None):
                while n:
                    size = min(n, 48000)
                    buf = stream.read(size * 4) if stream else b""
                    out.writeframesraw(buf.ljust(size * 4, b"\0"))
                    n -= size

            pos = 0
            for index, e, hold in events:
                end = round(index * 48000 / fps)
                block(end - pos, proc.stdout if proc else None)
                pos = end
                size = round(hold * 48000 / fps)
                if e.get("voice") in voices:
                    import io

                    voice = run(
                        "ffmpeg",
                        "-v",
                        "error",
                        "-i",
                        voices[e["voice"]],
                        "-vn",
                        "-t",
                        hold / fps,
                        "-f",
                        "s16le",
                        "-ac",
                        "2",
                        "-ar",
                        "48000",
                        "-",
                    )
                    block(size, io.BytesIO(voice))
                else:
                    block(size)
            block(round(frames * 48000 / fps) - pos, proc.stdout if proc else None)
            if proc:
                while proc.stdout.read(65536):
                    pass
                if proc.wait():
                    raise ValueError("Échec du décodage audio")
    finally:
        if proc:
            proc.stdout.close()
            proc.wait()
    return pcm


def decode_png(data, w, h):
    img = cv2.imdecode(
        np.frombuffer(base64.b64decode(data.split(",", 1)[1]), np.uint8),
        cv2.IMREAD_UNCHANGED,
    )
    if img is None or img.ndim != 3 or img.shape[2] != 4:
        raise ValueError("Calque PNG invalide")
    if img.shape[:2] != (h, w):
        img = cv2.resize(img, (w, h), interpolation=cv2.INTER_AREA)
    x, y, a, b = cv2.boundingRect(img[:, :, 3].copy())
    part = img[y : y + b, x : x + a]
    alpha = part[:, :, 3:].astype(np.float32) / 255
    return (x, y, a, b, part[:, :, :3] * alpha, 1 - alpha)


def paint(frame, layer, strength=1):
    x, y, a, b, rgb, inv = layer
    if a * b:
        region = frame[y : y + b, x : x + a]
        region[:] = np.clip(
            rgb * strength + region * (1 - strength + inv * strength) + 0.5, 0, 255
        ).astype("uint8")


def export(src, info, state, layers, voices, mode, height, progress=lambda v: None):
    from functools import lru_cache

    start = round(max(0, float(state["a"])) * info["fps"]) / info["fps"]
    end = min(float(state["b"]), info["duration"])
    fps = info["fps"]
    count = round((end - start) * fps) if mode != "Arrêt seul" else 1
    if count < 1:
        raise ValueError("Extrait trop court")
    h = min(height, info["h"]) // 2 * 2
    w = round(h * info["w"] / info["h"] / 2) * 2
    events = []
    total = 0.0
    emitted = 0
    for e in sorted(state["stops"], key=lambda x: x["t"]):
        if e["on"] and state["a"] <= e["t"] < state["b"]:
            total += float(e["duration"]) * fps
            n = max(1, round(total) - emitted)
            emitted += n
            events.append((max(0, min(count - 1, round((e["t"] - start) * fps))), e, n))
    holds = events if mode in ("Montage pédagogique", "Arrêt seul") else []

    def tails(frame, e, elapsed):
        for tail in e.get("tails", []):
            if elapsed < tail["seconds"]:
                paint(
                    frame,
                    layer(tail["key"]),
                    1 - elapsed / tail["seconds"] if tail["fade"] else 1,
                )

    @lru_cache(maxsize=3)
    def layer(key):
        return decode_png(layers[key], w, h)

    dest = (
        ROOT
        / "exports"
        / (time.strftime("%Y%m%d_%H%M%S") + "_" + uuid.uuid4().hex[:5] + ".mp4")
    )
    if mode == "Arrêt seul" and len(holds) != 1:
        raise ValueError("Choisissez un arrêt")
    with tempfile.TemporaryDirectory(dir=ROOT / "exports") as tmp:
        tmp = Path(tmp)
        sound = (
            audio(
                src,
                info,
                start,
                0 if mode == "Arrêt seul" else count,
                holds,
                fps,
                tmp,
                voices,
            )
            if not state.get("mute")
            else None
        )
        capture = cv2.VideoCapture(str(src))
        capture.set(cv2.CAP_PROP_POS_MSEC, start * 1000)
        cmd = [
            "ffmpeg",
            "-v",
            "error",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "bgr24",
            "-s",
            f"{w}x{h}",
            "-r",
            str(fps),
            "-i",
            "-",
        ]
        if sound:
            cmd += ["-i", str(sound), "-c:a", "aac", "-b:a", "160k"]
        cmd += [
            "-c:v",
            "libx264",
            "-threads",
            "4",
            "-preset",
            "veryfast",
            "-crf",
            "17",
            "-pix_fmt",
            "yuv420p",
            "-movflags",
            "+faststart",
            str(tmp / "out.mp4"),
        ]
        with (tmp / "ffmpeg.log").open("wb") as log:
            enc = sp.Popen(cmd, stdin=sp.PIPE, stderr=log, creationflags=0x08000000)
            try:
                j = 0
                for i in range(count):
                    ok, frame = capture.read()
                    if not ok:
                        if i >= count - 1 and i:
                            break
                        raise ValueError(f"Lecture interrompue à l’image {i}")
                    if frame.shape[:2] != (h, w):
                        frame = cv2.resize(frame, (w, h), interpolation=cv2.INTER_AREA)
                    base = frame.copy() if j < len(holds) and holds[j][0] == i else None
                    for index, e, _ in events:
                        if mode != "Extrait brut" and index <= i:
                            tails(frame, e, (i - index) / fps)
                    while j < len(holds) and holds[j][0] == i:
                        _, e, n = holds[j]
                        levels = e["levels"]
                        last = -1
                        for z in range(n):
                            level = (
                                min(
                                    levels - 1,
                                    int(z / (fps * 0.65)),
                                    int(z * levels / n),
                                )
                                if levels > 1
                                else 0
                            )
                            if z >= 0.75 * n:
                                level = levels - 1
                            if level != last:
                                frozen = base.copy()
                                for idx, other, _ in events:
                                    if other is not e and idx <= i:
                                        tails(frozen, other, (i - idx) / fps)
                                paint(frozen, layer(e["id"] + "-" + str(level)))
                                last = level
                            enc.stdin.write(memoryview(frozen))
                        j += 1
                    if mode != "Arrêt seul":
                        enc.stdin.write(memoryview(frame))
                    if i % 15 == 0:
                        progress(i / count)
            finally:
                capture.release()
                enc.stdin.close()
                enc.wait()
        if enc.returncode:
            raise ValueError((tmp / "ffmpeg.log").read_text(errors="replace")[-600:])
        result = probe(tmp / "out.mp4")
        if abs(
            result["duration"]
            - ((0 if mode == "Arrêt seul" else count) + sum(n for _, _, n in holds))
            / fps
        ) > max(0.1, 2 / fps):
            raise ValueError("Durée incohérente")
        os.replace(tmp / "out.mp4", dest)
    progress(1.0)
    return dest
