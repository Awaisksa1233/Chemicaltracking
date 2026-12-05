cd "$(dirname "$0")/.."
pkill -f "wrangler dev" ; pkill -f workerd; sleep 1
rm -rf .wrangler/state
npx wrangler d1 migrations apply rush-wash --local >/dev/null 2>&1
(nohup npx wrangler dev --port 8787 --ip 127.0.0.1 > ${TMPDIR:-/tmp}/wrangler-e2e.log 2>&1 &)
for i in $(seq 1 40); do curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:8787/ | grep -q 200 && break; sleep 1; done; echo server up
