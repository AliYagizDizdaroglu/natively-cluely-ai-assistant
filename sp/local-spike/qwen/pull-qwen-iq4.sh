#!/bin/bash
# Throttled download (user 2026-11-03: max 1.5 MB/s) of unsloth/Qwen3.8-27B-GGUF UD-IQ4_XS (14,252,845,984 bytes) into its own
# empty folder, resumable (-C -), retried on failure, then sha256-verified against the Hugging Face LFS oid. Prints sizes only.
DIR="/c/Users/sotka/ollama-gguf/qwen3.8-27b-iq4xs"
F="$DIR/Qwen3.8-27B-UD-IQ4_XS.gguf"
URL="https://huggingface.co/unsloth/Qwen3.8-27B-GGUF/resolve/main/Qwen3.8-27B-UD-IQ4_XS.gguf"
WANT_SIZE=14252845984
WANT_SHA=40fac4050e940397dbf13087afd50f4734a11805bf9d65ef8ddd7483470e6199
mkdir -p "$DIR"
for try in $(seq 1 30); do
    have=$(stat -c %s "$F" 2>/dev/null || echo 0)
    [ "$have" -ge "$WANT_SIZE" ] && break
    echo "$(date +%H:%M:%S) try $try from $have bytes"
    # 1.5 MB/s = 1,500,000 bytes/s; curl's k is 1024 bytes, so 1464k.
    curl -sS -L --fail --limit-rate 1464k -C - -o "$F" "$URL" || { echo "$(date +%H:%M:%S) curl exit $?"; sleep 30; }
done
have=$(stat -c %s "$F" 2>/dev/null || echo 0)
echo "$(date +%H:%M:%S) size $have (want $WANT_SIZE)"
[ "$have" -eq "$WANT_SIZE" ] || { echo "SIZE MISMATCH"; exit 1; }
got=$(sha256sum "$F" | cut -d' ' -f1)
[ "$got" = "$WANT_SHA" ] && echo "SHA256 OK" || { echo "SHA256 MISMATCH $got"; exit 1; }
