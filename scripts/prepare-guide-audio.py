"""Prepare Bengali guide recordings and add one Bengali narration per video scene."""
import argparse
import json
import shutil
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "apps/web"
SCENES = [
    "এস এস সি বা এইচ এস সি পরীক্ষার পরে কোথায় আবেদন করবে? নিজের প্রোফাইল দিয়ে শুরু করো।",
    "যোগ্যতা যাচাই করতে পরীক্ষার ফল, বিভাগ এবং পছন্দের বিষয় দাও।",
    "ফল বদলালে সম্ভাব্য শিক্ষাপথের স্কোর বদলায়। এই স্কোর ভর্তি নিশ্চিত করে না।",
    "কলেজ বা বিশ্ববিদ্যালয় খুঁজে প্রোগ্রাম দেখো। প্রতিষ্ঠানের ওয়েবসাইটে তথ্য যাচাই করো।",
    "ভর্তি বিজ্ঞপ্তিতে আবেদনের শেষ তারিখ দেখে নাও। এখানে উদাহরণ দেখানো হয়েছে।",
    "তালিকা থেকে বুয়েট বেছে নাও। মানচিত্রে ক্যাম্পাস দেখো এবং প্রকাশিত গাইড শোনো।",
    "প্রতিষ্ঠানের আলোচনায় প্রশ্ন করো। উত্তর পেলে ভর্তি নির্দেশিকার সঙ্গে মিলিয়ে নাও।",
]


def ffmpeg(*args):
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", *args], check=True)


def speak(text, voice, output):
    subprocess.run(["espeak-ng", "-v", voice, "-s", "150", "-w", output, "--stdin"],
                   input=text, text=True, check=True)


def duration(path):
    result = subprocess.check_output(["ffprobe", "-v", "error", "-show_format",
                                      "-of", "json", path], text=True)
    return float(json.loads(result)["format"]["duration"])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--video", type=Path, default=WEB / "public/media/edupath-admission-guide-en.mp4")
    video = parser.parse_args().video.resolve()
    for tool in ("espeak-ng", "ffmpeg", "ffprobe"):
        if not shutil.which(tool):
            parser.exit(1, "Install the Ubuntu packages espeak-ng and ffmpeg first.\n")
    with tempfile.TemporaryDirectory(dir=video.parent) as dirname:
        tmp = Path(dirname)
        for lang in ("bn", "en"):
            script = (WEB / f"public/audio/edupath-guide-{lang}.txt").read_text().strip()
            speak(script, lang, tmp / "voice.wav")
            ffmpeg("-i", tmp / "voice.wav", "-codec:a", "libmp3lame", "-q:a", "4", tmp / f"{lang}.mp3")
        total = duration(video)
        if not (62.9 <= total <= 63.3 or 71.9 <= total <= 72.2):
            parser.exit(1, "Expected the seven-scene EduPath walkthrough.\n")
        scene_files = []
        for i, line in enumerate(SCENES):
            speak(line, "bn", tmp / "voice.wav")
            # Leave a short pause before the next nine-second slide.
            tempo = max(1, duration(tmp / "voice.wav") / 8.5)
            name = f"scene-{i}.wav"
            ffmpeg("-i", tmp / "voice.wav", "-af", f"atempo={tempo},apad", "-t", "9", tmp / name)
            scene_files.append(f"file '{name}'")
        (tmp / "scenes.txt").write_text("\n".join(scene_files))
        ffmpeg("-i", video, "-f", "concat", "-safe", "0", "-i", tmp / "scenes.txt",
               "-t", "63", "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac",
               "-metadata:s:a:0", "language=ben", "-movflags", "+faststart", tmp / "final.mp4")
        ffmpeg("-i", tmp / "final.mp4", "-map", "0:a:0", "-f", "null", "-")
        target = WEB / "src/assets/guides"
        target.mkdir(parents=True, exist_ok=True)
        for lang in ("bn", "en"):
            (tmp / f"{lang}.mp3").replace(target / f"{lang}.mp3")
        (tmp / "final.mp4").replace(video)
    print("Prepared Bengali walkthrough and Bengali/English audio guides.")


if __name__ == "__main__":
    main()
