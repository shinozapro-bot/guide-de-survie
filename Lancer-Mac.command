#!/bin/bash
# GUIDE DE SURVIE : lanceur Mac (double-clic). Premiere fois : clic droit > Ouvrir.
cd "$(dirname "$0")"
M=$(ls ia/*.gguf 2>/dev/null | head -1)
if [ -f ia/llamafile ] && [ -n "$M" ]; then
  chmod +x ia/llamafile; xattr -d com.apple.quarantine ia/llamafile 2>/dev/null
  ./ia/llamafile --server --gpu disable -c 8192 --host 127.0.0.1 --port 8080 -m "$M" & LP=$!
  trap "kill $LP 2>/dev/null" EXIT
fi
if xcode-select -p >/dev/null 2>&1 && command -v python3 >/dev/null 2>&1; then
  (sleep 1; open "http://localhost:47777/") &
  python3 -m http.server 47777 --bind 127.0.0.1
else
  open index.html
  [ -n "$LP" ] && wait $LP
fi
