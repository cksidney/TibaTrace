#!/usr/bin/env bash
# Exercise the built worker's real broker transport before image publication.
set -euo pipefail

image=${1:?Usage: check_release_worker.sh IMAGE EVIDENCE_JSON}
evidence=${2:?Usage: check_release_worker.sh IMAGE EVIDENCE_JSON}
redis_image='redis:7-alpine@sha256:02f2cc4882f8bf87c79a220ac958f58c700bdec0dfb9b9ea61b62fb0e8f1bfcf'
prefix="tibatrace-worker-check-${GITHUB_RUN_ID:-local}-$$"
network="${prefix}-network"
broker="${prefix}-redis"
worker="${prefix}-worker"
work_dir=$(mktemp -d)
log_path="${evidence%.json}.log"
mkdir -p "$(dirname "$evidence")"

cleanup() {
  result=$?
  set +e
  docker logs "$worker" > "$log_path" 2>&1
  docker rm -fv "$worker" "$broker" >/dev/null 2>&1
  docker network rm "$network" >/dev/null 2>&1
  rm -rf "$work_dir"
  exit "$result"
}
trap cleanup EXIT

python3 - "$evidence" "$image" "$redis_image" <<'PY'
import json, pathlib, sys
pathlib.Path(sys.argv[1]).write_text(json.dumps({
    "status": "FAIL", "image": sys.argv[2], "redis_image": sys.argv[3],
    "probe": "Real Redis transport, worker startup and control ping",
    "clinical_stock_financial_writes": 0,
}, indent=2) + "\n")
PY

docker network create "$network" >/dev/null
docker run -d --name "$broker" --network "$network" --tmpfs /data \
  "$redis_image" redis-server --save '' --appendonly no \
  --requirepass ci-runtime-not-a-secret >/dev/null

broker_ready=false
for _ in $(seq 1 30); do
  if docker exec -e REDISCLI_AUTH=ci-runtime-not-a-secret "$broker" redis-cli ping 2>/dev/null | grep -q PONG; then
    broker_ready=true
    break
  fi
  sleep 1
done
[ "$broker_ready" = true ] || { echo 'Redis startup failed' >&2; exit 1; }

docker run -d --name "$worker" --network "$network" --read-only --tmpfs /tmp \
  -e DJANGO_SETTINGS_MODULE=dawatrace.settings.base \
  -e DAWATRACE_ENV=ci \
  -e DAWATRACE_SECRET_KEY=ci-runtime-not-a-secret \
  -e DAWATRACE_OBJECT_SIGNING_KEY=ci-runtime-not-a-secret \
  -e DAWATRACE_DATABASE_URL=sqlite:////tmp/release-worker.sqlite3 \
  -e "DAWATRACE_REDIS_URL=redis://:ci-runtime-not-a-secret@${broker}:6379/0" \
  -e "DAWATRACE_CELERY_BROKER_URL=redis://:ci-runtime-not-a-secret@${broker}:6379/1" \
  -e "DAWATRACE_CELERY_RESULT_BACKEND=redis://:ci-runtime-not-a-secret@${broker}:6379/2" \
  "$image" celery -A dawatrace worker --loglevel=INFO --pool=solo \
  --concurrency=1 --queues=dawatrace-clinical >/dev/null

worker_ready=false
for _ in $(seq 1 18); do
  [ "$(docker inspect --format '{{.State.Running}}' "$worker")" = true ] || {
    echo 'Worker exited before responding to the real broker ping' >&2
    exit 1
  }
  if docker exec "$worker" celery -A dawatrace inspect ping --timeout=5 --json \
      > "$work_dir/ping.json" 2> "$work_dir/ping.stderr"; then
    worker_ready=true
    break
  fi
  sleep 2
done
[ "$worker_ready" = true ] || { echo 'Worker did not answer the real broker ping' >&2; exit 1; }

docker exec "$worker" python -c \
  'import json,celery,kombu,redis; print(json.dumps({"celery":celery.__version__,"kombu":kombu.__version__,"redis_py":redis.__version__}))' \
  > "$work_dir/versions.json"
python3 - "$evidence" "$work_dir/ping.json" "$work_dir/versions.json" <<'PY'
import json, pathlib, sys
path = pathlib.Path(sys.argv[1])
record = json.loads(path.read_text())
replies = json.loads(pathlib.Path(sys.argv[2]).read_text())
assert replies and all(reply.get("ok") == "pong" for reply in replies.values()), replies
record.update(status="PASS", worker_ping="pong", versions=json.loads(pathlib.Path(sys.argv[3]).read_text()))
path.write_text(json.dumps(record, indent=2) + "\n")
print(json.dumps(record))
PY
