# Local admission guides

The bundled MP4 contains Bengali narration. Both standalone MP3 recordings ship with the app.
Rebuilding the video reuses its existing narration. To replace the recordings, run
`python3 scripts/prepare-guide-audio.py --recordings DIRECTORY` with ffmpeg and ffprobe installed.
Supply bn.mp3, en.mp3 and twelve Bengali clips named scene-1.mp3 through scene-12.mp3,
one complete narration per scene. Each slide follows its narration length. Rebuild the web client and import the updated MP4 from
apps/api with `node scripts/import-guide.mjs`.

The audio card uses the selected language. Verified campus and global audio
have priority, followed by a configured VITE_GUIDE_AUDIO_BN_URL or
VITE_GUIDE_AUDIO_EN_URL, then the bundled recording and device speech.
