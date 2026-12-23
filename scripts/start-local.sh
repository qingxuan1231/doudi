#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")/.."

if ! command -v npx >/dev/null 2>&1; then
  printf '%s\n' 'Doubao Local Bridge（豆地） 需要 Node.js 22.19 或更高版本（包含 npm/npx）。' >&2
  exit 1
fi

bootstrap() {
  npx --yes --package=node@22.19.0 --package=pnpm@10.18.3 pnpm "$@"
}

printf '%s\n' 'Doubao Local Bridge（豆地）：正在检查依赖…'
if [ ! -f node_modules/typescript/bin/tsc ]; then
  bootstrap install --frozen-lockfile --force
else
  bootstrap install --frozen-lockfile
fi
printf '%s\n' 'Doubao Local Bridge（豆地）：正在构建本地服务…'
bootstrap build
printf '\n管理页面：http://127.0.0.1:8765/\nOpenAI Base URL：http://127.0.0.1:8765/v1\n按 Ctrl+C 停止服务。\n'
bootstrap standalone
