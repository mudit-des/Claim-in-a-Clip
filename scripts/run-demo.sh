#!/usr/bin/env bash
# Keeps the mobile demo alive and self-healing: the backend, a public tunnel, and the address the team QR resolves to.
# Run:  ./scripts/run-demo.sh   (leave it running; it restarts anything that stops and republishes the new address)
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; REPO="adithyameroju/Claim-in-a-Clip"; LOG=/tmp/cc-tunnel.log
cd "$ROOT/backend"
command -v caffeinate >/dev/null && { caffeinate -dims -w $$ & }
ensure_server() { curl -s -m 3 localhost:8787/health >/dev/null || { (node --env-file=.env server.js >/tmp/cc-server.log 2>&1 &); sleep 2; }; }
publish() { # writes tunnel.json on the 'tunnel' branch (address only, no secrets)
  local body sha; body=$(printf '{"url":"%s","updated":"%s"}' "$1" "$(date -u +%FT%TZ)" | base64 | tr -d '\n')
  sha=$(gh api "repos/$REPO/contents/tunnel.json?ref=tunnel" --jq .sha 2>/dev/null || true)
  gh api -X PUT "repos/$REPO/contents/tunnel.json" -f message="demo address" -f content="$body" -f branch=tunnel ${sha:+-f sha="$sha"} >/dev/null
}
while true; do
  ensure_server
  : > "$LOG"; cloudflared tunnel --protocol http2 --metrics 127.0.0.1:20241 --url http://localhost:8787 >"$LOG" 2>&1 & TP=$!
  URL=""; for i in $(seq 1 40); do URL=$(grep -a -o -E "https://[a-z0-9-]*\.trycloudflare\.com" "$LOG" | grep -v "^https://api\." | tail -1); [ -n "$URL" ] && break; sleep 2; done
  if [ -n "$URL" ]; then sleep 8; publish "$URL" && echo "$(date +%T) live at $URL"; fi
  # watchdog: restart the tunnel when it stops answering
  # (resolves through 1.1.1.1: this Mac's own DNS can lag on a brand-new trycloudflare name, which used to kill healthy tunnels)
  # Two checks every 15 s: cloudflared's own /ready (is it connected to Cloudflare right now?) and the public address.
  # Not connected for 45 s, or the public address failing for 2 minutes, means a fresh tunnel.
  H=${URL#https://}; nr=0; pf=0; while kill -0 $TP 2>/dev/null; do ensure_server
    if curl -s -f -m 3 -o /dev/null http://127.0.0.1:20241/ready; then nr=0; else nr=$((nr+1)); fi
    IP=$(dig +short @1.1.1.1 "$H" A 2>/dev/null | grep -E '^[0-9.]+$' | head -1)
    if [ -n "$IP" ] && curl -s -f -m 8 -o /dev/null --resolve "$H:443:$IP" "$URL/health"; then pf=0; else pf=$((pf+1)); fi
    if [ $nr -ge 3 ] || [ $pf -ge 8 ]; then echo "$(date +%T) tunnel down (not-ready=$nr public-fails=$pf), restarting"; break; fi
    sleep 15; done
  kill $TP 2>/dev/null; sleep 3
done
