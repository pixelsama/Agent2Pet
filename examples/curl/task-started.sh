#!/usr/bin/env sh

curl -X POST http://127.0.0.1:7788/event \
  -H "Content-Type: application/json" \
  -d '{"version":"1.0","source":"demo","event":"task_started","message":"收到任务"}'
