#!/usr/bin/env bash
[ "$CLAUDE_CODE_REMOTE" = "true" ] || exit 0
cd "$CLAUDE_PROJECT_DIR" || exit 2

if bash scripts/check.sh > /tmp/check.log 2>&1 < /dev/null; then
  rm -f /tmp/check.tries
  exit 0
fi

echo try >> /tmp/check.tries
tries=$(wc -l < /tmp/check.tries | tr -d ' ')
if [ "$tries" -gt 3 ]; then
  rm -f /tmp/check.tries
  printf '%s\n' '{"systemMessage": "scripts/check.sh is still failing after three tries"}'
  exit 0
fi

{
  echo "scripts/check.sh failed:"
  tail -n 80 /tmp/check.log | tail -c 8000
  echo "If a check is wrong or you can't reach something, don't work around it. Say what's blocking you."
} >&2

echo "Checks failed"
exit 2
