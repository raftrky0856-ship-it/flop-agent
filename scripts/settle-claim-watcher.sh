#!/bin/bash
# Klaim refill otomatis setiap sesi settle.
#
# Memantau log worker kriptolia (baris "Selesai ✓" = sesi ditutup dan miner
# dibayar). Setiap ada baris Selesai baru, watcher memicu service klaim refill
# lewat systemctl start. Watcher hanya memicu; satu pemilik klaim tetap
# service refill itu sendiri, jadi pemicu berulang tidak membuat klaim ganda
# (systemctl start pada service yang sudah aktif tidak melakukan apa-apa).
#
# Konfigurasi lewat environment (semua opsional):
#   FLOP_LOG_DIR       direktori log kriptolia (default /root/flop-kriptolia)
#   FLOP_WORKER        nomor worker log yang dipantau (default 1)
#   FLOP_REFILL_UNIT   unit systemd klaim refill (default flop-refill.service)
#   FLOP_WATCH_STATE   file state jumlah settle terakhir
#   FLOP_WATCH_LOG     file log watcher
#   FLOP_WATCH_POLL    interval cek detik (default 30)
set -u

LOG_DIR="${FLOP_LOG_DIR:-/root/flop-kriptolia}"
WORKER="${FLOP_WORKER:-1}"
REFILL_UNIT="${FLOP_REFILL_UNIT:-flop-refill.service}"
STATE="${FLOP_WATCH_STATE:-/root/flop-refill/settle-claim-watcher.state}"
WATCH_LOG="${FLOP_WATCH_LOG:-/root/flop-refill/settle-claim-watcher.log}"
POLL="${FLOP_WATCH_POLL:-30}"

mkdir -p "$(dirname "$STATE")" "$(dirname "$WATCH_LOG")"

while true; do
  TODAY="$(date +%F)"
  FILE="$LOG_DIR/kriptolia-${TODAY}-w${WORKER}.log"
  COUNT=0
  if [ -f "$FILE" ]; then
    COUNT="$(grep -c 'Selesai ✓' "$FILE" 2>/dev/null || true)"
    [ -n "$COUNT" ] || COUNT=0
  fi
  PREV="$(cat "$STATE" 2>/dev/null || echo "$COUNT")"
  case "$PREV" in (*[!0-9]*|'') PREV="$COUNT" ;; esac
  if [ "$COUNT" -gt "$PREV" ]; then
    echo "$(date -Is) settle baru: $PREV -> $COUNT, memicu $REFILL_UNIT" >> "$WATCH_LOG"
    systemctl start "$REFILL_UNIT" || true
  fi
  echo "$COUNT" > "$STATE"
  sleep "$POLL"
done
