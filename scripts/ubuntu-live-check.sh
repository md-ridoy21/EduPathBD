#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
api=${EDUPATH_API_URL:-http://localhost:4000}
npm run production:runtime-check -- --api-url "$api" --allow-http
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
asset=apps/web/public/media/edupath-admission-guide-en.mp4
url="$api/api/media/admission-guide.mp4"
curl -fsS "$url" -o "$tmp/guide.mp4"
cmp "$asset" "$tmp/guide.mp4"
codec=$(ffprobe -v error -select_streams a:0 -show_entries stream=codec_name -of csv=p=0 "$tmp/guide.mp4")
test "$codec" = aac
status=$(curl -fsS --range 0-255 -D "$tmp/headers" -o "$tmp/first" -w '%{http_code}' "$url")
test "$status" = 206
size=$(stat -c %s "$asset")
tr -d '\r' < "$tmp/headers" | grep -Fxi "Content-Range: bytes 0-255/$size" >/dev/null
head -c 256 "$asset" | cmp - "$tmp/first"
echo "PASS: the API served the imported video with AAC narration and the correct byte range."
NODE_ENV=production DEMO_MODE=false npm run production:integrations-check
