# Local admission guides

The walkthrough and both MP3 recordings ship with the project. To regenerate them on Ubuntu, install `espeak-ng` and `ffmpeg`. From the repository root run
`python3 scripts/prepare-guide-audio.py`. This renders the two scripts here
to Bengali and English MP3 files in `apps/web/src/assets/guides` and adds
Bengali narration to the seven scenes of the bundled MP4. Vite picks up the
recordings when building the app. The video is also the input to the existing
PostgreSQL importer (`cd apps/api && node scripts/import-guide.mjs`).

The audio card uses the selected language. Verified campus and global audio
have priority, followed by a configured VITE_GUIDE_AUDIO_BN_URL or
VITE_GUIDE_AUDIO_EN_URL, then the bundled recording and device speech.
