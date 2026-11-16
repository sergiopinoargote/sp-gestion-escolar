#!/bin/sh
# Ejecuta las pruebas de API contra una base de datos propia, recreada en cada
# ejecución, para no tocar los datos de desarrollo. Uso: npm run test:api
set -e
cd "$(dirname "$0")/.."

set -a; . ./.env; set +a
TEST_DB="sge_escolar_test"
TEST_PORT=3999
ADMIN_URL="${DATABASE_URL%%\?*}"                      # sin parámetros, para psql
TEST_URL="$(printf '%s' "$DATABASE_URL" | sed -E "s#/[^/?]+(\?|\$)#/${TEST_DB}\1#")"

psql "$ADMIN_URL" -q -c "DROP DATABASE IF EXISTS ${TEST_DB} WITH (FORCE)" -c "CREATE DATABASE ${TEST_DB}"
DATABASE_URL="$TEST_URL" npx prisma migrate deploy >/dev/null
DATABASE_URL="$TEST_URL" npx tsx prisma/seed/seed.ts >/dev/null

UPLOADS="$(mktemp -d)"
# Límite de la biblioteca reducido a 1 MB para probar el rechazo sin subir 200 MB.
DATABASE_URL="$TEST_URL" PORT="$TEST_PORT" UPLOAD_DIR="$UPLOADS" LIBRARY_MAX_UPLOAD_BYTES=1048576 node dist/main.js >/tmp/sge-api-test.log 2>&1 &
API_PID=$!
trap 'kill $API_PID 2>/dev/null || true; wait $API_PID 2>/dev/null || true; rm -rf "$UPLOADS"' EXIT

for _ in $(seq 1 40); do
  curl -sf "http://localhost:${TEST_PORT}/api/v1/health" >/dev/null && break
  sleep 0.25
done

export API_URL="http://localhost:${TEST_PORT}/api/v1"
export UPLOAD_DIR="$UPLOADS"
for file in test/api/[0-9]*.mjs; do
  echo "== $file"
  node "$file" || { echo "--- log de la API"; tail -30 /tmp/sge-api-test.log; exit 1; }
done
echo "Todas las pruebas de API pasaron."
