#!/usr/bin/env bash
# Validates the EPUB that the Book screen produces with the W3C's EPUBCheck (the reference validator
# used by Apple Books, Kobo, Google Play Books and most distributors). Target: 0 errors, 0 warnings.
#
# 1. Get EPUBCheck once (Java 11+ required). The jar is not committed:
#      curl -fsSL -o /tmp/epubcheck.zip https://github.com/w3c/epubcheck/releases/download/v5.2.1/epubcheck-5.2.1.zip
#      unzip -q /tmp/epubcheck.zip -d /tmp
#      export EPUBCHECK_JAR=/tmp/epubcheck-5.2.1/epubcheck.jar
# 2. Start the dev server:   PORT=3105 AI_PROVIDER=mock npx next dev --hostname 127.0.0.1 --port 3105
# 3. Run:                    PORT=3105 tests/export/epubcheck.sh
#
# The script exports the sample novel through the real interface for each book style and cover template,
# in French, English and Russian, and checks every file. The unit-level EPUBCheck runs in
# tests/e2e/publish.spec.ts use the same jar when EPUBCHECK_JAR is set.
set -euo pipefail

: "${EPUBCHECK_JAR:?Set EPUBCHECK_JAR to the path of epubcheck.jar (see the header of this script).}"
PORT="${PORT:-3000}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="$(mktemp -d)"
trap 'rm -rf "$OUT"' EXIT

status=0
run() {
  local name="$1"; shift
  local file="$OUT/$name.epub"
  node --experimental-strip-types --no-warnings "$ROOT/tests/export/build-sample-epub.mts" "$file" --port "$PORT" "$@" > /dev/null
  if java -jar "$EPUBCHECK_JAR" "$file" 2>&1 | grep -v "JAVA_TOOL_OPTIONS" | tee "$OUT/$name.log" | grep -q "No errors or warnings detected"; then
    echo "ok    $name"
  else
    echo "FAIL  $name"
    cat "$OUT/$name.log"
    status=1
  fi
}

run classique-bandeau --theme classique --template bandeau
run moderne-polar --theme moderne --template polar --palette nuit
run epure-epure --theme epure --template epure --palette sauge
run classique-blanche-en --template blanche --lang English
run moderne-arche-ru --theme moderne --template arche --lang Русский
run classique-soleil --template soleil --palette orange
exit $status
