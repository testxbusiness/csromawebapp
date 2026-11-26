#!/usr/bin/env bash
set -euo pipefail

usage() {
  echo "Usage: $0 2026-12-DD" >&2
  echo "Use a date from 2026-12-01 through 2026-12-31." >&2
  exit 2
}

[[ $# -eq 1 ]] || usage
simulation_date="$1"
[[ "$simulation_date" =~ ^2026-12-(0[1-9]|[12][0-9]|3[01])$ ]] || usage

echo "Starting local Next.js with Advent date $simulation_date. Stop with Ctrl+C; a normal npm run dev uses the real date."
NEXT_PUBLIC_ADVENT_TEST_DATE="$simulation_date" npm run dev
