#!/usr/bin/env bash
set -u
label="$1"; shift
dir="/Users/pkerschbaum/workspace/cup/.amp/in/profiling/runs"
mkdir -p "${dir}"
python3 /Users/pkerschbaum/workspace/cup/.amp/in/profiling/sample.py "${dir}/${label}.jsonl" &
sampler=$!
sleep 3
start=$(python3 -c 'import time;print(time.time())')
swap_start=$(sysctl -n vm.swapusage)
"$@" > "${dir}/${label}.log" 2>&1
code=$?
end=$(python3 -c 'import time;print(time.time())')
sleep 2
kill "${sampler}"; wait "${sampler}" 2>/dev/null
printf '{"label":"%s","start":%s,"end":%s,"exit":%s,"cmd":"%s","swap_start":"%s"}\n' "${label}" "${start}" "${end}" "${code}" "$*" "${swap_start}" >> "${dir}/meta.jsonl"
echo "${label}: exit ${code}, $(python3 -c "print(round(${end}-${start},1))") s"
