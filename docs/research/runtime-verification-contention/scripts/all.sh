#!/usr/bin/env bash
set -u
cd /Users/pkerschbaum/workspace/cup
r=.amp/in/profiling/run.sh
settle() { sleep 20; }
for i in 1 2 3; do $r "components-$i" pnpm --filter @cup/web-app test:components; settle; done
for i in 1 2 3; do $r "unit-tests-$i" pnpm turbo run turbo:test "--filter=!@cup/web-app" --force --only --output-logs=errors-only; settle; done
for i in 1 2 3; do $r "app-e2e-$i" pnpm --filter @cup/e2e test:e2e; settle; done
for i in 1 2 3; do $r "source-material-e2e-$i" pnpm --filter @cup/prepare-source-material test:e2e; settle; done
for i in 1 2 3; do $r "android-$i" pnpm --filter @cup/mobile-e2e test:e2e --project android; settle; done
for i in 1 2 3; do $r "ios-$i" pnpm --filter @cup/mobile-e2e test:e2e --project ios; settle; done
for i in 1 2 3; do $r "mobile-both-$i" pnpm --filter @cup/mobile-e2e test:e2e; settle; done
$r "contention-app-e2e-plus-mobile" bash -c 'pnpm --filter @cup/mobile-e2e test:e2e > .amp/in/profiling/runs/contention-mobile.log 2>&1 & m=$!; sleep 30; pnpm --filter @cup/e2e test:e2e; a=$?; wait $m; b=$?; echo "app=$a mobile=$b"; [ $a = 0 ] && [ $b = 0 ]'
echo ALL DONE
