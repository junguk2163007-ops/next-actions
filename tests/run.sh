#!/usr/bin/env bash
# 전체 테스트 실행:  bash tests/run.sh
# playwright 가 전역 설치된 경로를 쓴다 (없으면 `npm i playwright` 후 NODE_PATH 지정)
set -e
cd "$(dirname "$0")"
export NODE_PATH="${NODE_PATH:-/opt/node-tools/node_modules}"
for t in brand link app sw layout desktop data tools settings widget simplenote archive sync race artifact sound; do
  [ -f "$t.test.js" ] && node "$t.test.js"
done
echo "ALL PASS"
