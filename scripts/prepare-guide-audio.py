"""Time each walkthrough slide to its narration, or reuse the bundled soundtrack."""
import argparse
import json
import math
import subprocess
import tempfile
from pathlib import Path

WEB = Path(__file__).resolve().parents[1] / "apps/web"
BUNDLED = WEB / "public/media/edupath-admission-guide-en.mp4"
FPS = 24
SCENES = 12


def ffmpeg(*args):
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", *args], check=True)


def probe(path):
    data = subprocess.check_output(["ffprobe", "-v", "error", "-show_chapters", "-show_format",
                                    "-of", "json", path], text=True)
    return json.loads(data)


def timing(path):
    chapters = probe(path)["chapters"]
    if not chapters:  # The original screenshot builder holds each slide for nine seconds.
        return [(9 * i, 9) for i in range(SCENES)]
    if len(chapters) != SCENES:
        raise ValueError("Expected twelve walkthrough chapters")
    return [(float(c["start_time"]), float(c["end_time"]) - float(c["start_time"])) for c in chapters]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--video", type=Path, default=BUNDLED)
    parser.add_argument("--recordings", type=Path, help="bn.mp3, en.mp3 and scene-1.mp3 through scene-12.mp3")
    args = parser.parse_args()
    video = args.video.resolve()
    source_scenes = timing(video)
    with tempfile.TemporaryDirectory(dir=video.parent) as dirname:
        tmp = Path(dirname)
        narration = BUNDLED
        if args.recordings:
            frames = []
            for i in range(SCENES):
                clean = tmp / "voice.wav"
                # Trim only the outer silence. Preserve pauses within each sentence.
                edge = "silenceremove=start_periods=1:start_threshold=-55dB:start_silence=0.08"
                ffmpeg("-i", args.recordings / f"scene-{i+1}.mp3", "-af", f"{edge},areverse,{edge},areverse",
                       "-ar", "48000", "-ac", "1", clean)
                length = float(probe(clean)["format"]["duration"])
                count = math.ceil((length + 0.25) * FPS)
                frames.append(count)
                ffmpeg("-i", clean, "-af", f"apad,atrim=end_sample={count * 48000 // FPS}",
                       tmp / f"speech-{i}.wav")
            (tmp / "audio.txt").write_text("\n".join(f"file 'speech-{i}.wav'" for i in range(SCENES)))
            narration = tmp / "speech.m4a"
            ffmpeg("-f", "concat", "-i", tmp / "audio.txt", "-c:a", "aac", "-b:a", "112k", narration)
            for lang in ("bn", "en"):
                ffmpeg("-i", args.recordings / f"{lang}.mp3", "-af", "apad=pad_dur=0.65",
                       "-ar", "44100", "-c:a", "libmp3lame", "-b:a", "112k", tmp / f"{lang}.mp3")
        else:
            frames = [round(length * FPS) for _, length in timing(BUNDLED)]

        metadata = [";FFMETADATA1"]
        cursor = 0
        for i, ((start, length), count) in enumerate(zip(source_scenes, frames)):
            image = tmp / "slide.png"
            ffmpeg("-ss", str(start + length / 2), "-i", video, "-frames:v", "1", image)
            ffmpeg("-loop", "1", "-framerate", str(FPS), "-i", image, "-frames:v", str(count),
                   "-c:v", "libx264", "-tune", "stillimage", "-pix_fmt", "yuv420p", tmp / f"slide-{i}.mp4")
            metadata.extend(["[CHAPTER]", f"TIMEBASE=1/{FPS}", f"START={cursor}",
                             f"END={cursor + count}", f"title=Scene {i+1}"])
            cursor += count
        (tmp / "chapters.txt").write_text("\n".join(metadata) + "\n")
        # Explicit frame durations keep chapter boundaries stable across rebuilds.
        (tmp / "slides.txt").write_text("\n".join(
            f"file 'slide-{i}.mp4'\nduration {count / FPS:.9f}" for i, count in enumerate(frames)))
        out = tmp / "guide.mp4"
        ffmpeg("-f", "concat", "-i", tmp / "slides.txt", "-i", narration, "-i", tmp / "chapters.txt",
               "-map", "0:v:0", "-map", "1:a:0", "-map_chapters", "2", "-c", "copy",
               "-metadata:s:a:0", "language=ben", "-movflags", "+faststart", out)
        if args.recordings:
            for lang in ("bn", "en"):
                (tmp / f"{lang}.mp3").replace(WEB / f"src/assets/guides/{lang}.mp3")
        out.replace(video)


if __name__ == "__main__":
    main()
