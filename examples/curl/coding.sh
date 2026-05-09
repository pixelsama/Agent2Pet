#!/usr/bin/env sh

curl -X POST http://127.0.0.1:7788/event \
  -H "Content-Type: application/json" \
  -d '{"version":"1.0","source":"demo","event":"task_progress","stage":"coding","message":"正在写代码","mood":"focused"}'
