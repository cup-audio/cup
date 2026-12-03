#!/usr/bin/env bash
set -u
cd /Users/pkerschbaum/workspace/cup
while ! grep -q "^android-1:" .amp/in/profiling/all.log; do sleep 2; done
pkill -P 20063; kill 20063
sleep 20
r=.amp/in/profiling/run.sh
$r "ios-1" pnpm --filter @cup/mobile-e2e test:e2e --project ios; sleep 20
$r "mobile-both-1" pnpm --filter @cup/mobile-e2e test:e2e; sleep 20
$r "contention-app-e2e-plus-mobile" bash -c 'pnpm --filter @cup/mobile-e2e test:e2e > .amp/in/profiling/runs/contention-mobile.log 2>&1 & m=$!; sleep 90; pnpm --filter @cup/e2e test:e2e; a=$?; wait $m; b=$?; echo "app=$a mobile=$b"; [ $a = 0 ] && [ $b = 0 ]'
echo ALL DONE
