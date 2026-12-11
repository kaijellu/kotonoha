#!/bin/sh
set -eu
frontend="http://127.0.0.1:${FRONTEND_PORT:-3000}"
backend="http://127.0.0.1:${BACKEND_PORT:-8000}"
curl -fsS "$frontend/" | grep -q KOTONOHA
curl -fsS "$frontend/api/v1/health" | grep -q '"database":"postgresql"'
curl -fsS "$backend/docs" | grep -q 'Swagger UI'
curl -fsS "$backend/openapi.json" | grep -q '/api/v1/training'
docker compose ps
