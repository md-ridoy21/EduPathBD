"""Attach narration to the seven-scene EduPath walkthrough."""
import argparse
import shutil
import subprocess
import tempfile
from pathlib import Path

WEB = Path(__file__).resolve().parents[1] / "apps/web"
BUNDLED = WEB / "public/media/edupath-admission-guide-en.mp4"


BENGALI_TEMPO = 1.22


def ffmpeg(*args):
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", *args], check=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--video", type=Path, default=BUNDLED)
    parser.add_argument("--recordings", type=Path, help="Directory with bn.mp3, en.mp3 and scene-1.mp3 through scene-7.mp3")
    args = parser.parse_args()
    video = args.video.resolve()
    with tempfile.TemporaryDirectory(dir=video.parent) as dirname:
        tmp = Path(dirname)
        narration = BUNDLED
        if args.recordings:
            segments = []
            for i in range(1, 8):
                source = args.recordings / f"scene-{i}.mp3"
                length = subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration",
                                                  "-of", "csv=p=0", source], text=True)
                if float(length) / BENGALI_TEMPO > 9:
                    parser.error(f"{source.name} exceeds its nine-second scene")
                name = f"{i}.wav"
                ffmpeg("-i", source, "-af", f"atempo={BENGALI_TEMPO},loudnorm=I=-18:TP=-1.5:LRA=9,aresample=44100,apad,atrim=end_sample=396900,asetpts=N/SR/TB", "-ar", "44100",
                       "-ac", "1", tmp / name)
                segments.append(f"file '{name}'")
            (tmp / "scenes.txt").write_text("\n".join(segments))
            narration = tmp / "narration.m4a"
            ffmpeg("-f", "concat", "-safe", "0", "-i", tmp / "scenes.txt", "-c:a", "aac", "-b:a", "96k", narration)
            for lang in ("bn", "en"):
                source = args.recordings / f"{lang}.mp3"
                ffmpeg("-i", source, "-map", "0:a:0", "-f", "null", "-")
                if lang == "bn":
                    ffmpeg("-i", source, "-af", f"atempo={BENGALI_TEMPO}", "-c:a", "libmp3lame",
                           "-b:a", "96k", tmp / "bn.mp3")
                else:
                    shutil.copyfile(source, tmp / "en.mp3")
        output = tmp / "final.mp4"
        ffmpeg("-i", video, "-i", narration, "-map", "0:v:0", "-map", "1:a:0", "-c", "copy", "-t", "63",
               "-metadata:s:a:0", "language=ben", "-movflags", "+faststart", output)
        if args.recordings:
            for lang in ("bn", "en"):
                (tmp / f"{lang}.mp3").replace(WEB / f"src/assets/guides/{lang}.mp3")
        output.replace(video)


if __name__ == "__main__":
    main()
