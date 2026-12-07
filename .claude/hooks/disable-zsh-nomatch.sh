#!/bin/sh
set -e

if [ -n "${CLAUDE_ENV_FILE:-}" ]; then
    printf '%s\n' 'if [ -n "${ZSH_VERSION:-}" ]; then \builtin setopt NO_NOMATCH; fi' >>"${CLAUDE_ENV_FILE}"
fi
