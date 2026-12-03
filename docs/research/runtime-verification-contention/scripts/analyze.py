import json, statistics, sys, os

d = "/Users/pkerschbaum/workspace/cup/.amp/in/profiling/runs"
NCPU = 14
meta = [json.loads(l) for l in open(os.path.join(d, "meta.jsonl"))]
idle = None
rows = []
for m in meta:
    samples = [json.loads(l) for l in open(os.path.join(d, m["label"] + ".jsonl"))]
    if not any(k in m["label"] for k in ("android", "ios", "mobile", "contention")):
        for x in samples:
            for key in ("cats", "catmem"):
                if "xcodebuild-wda" in x[key]:
                    x[key]["esbuild"] = x[key].pop("xcodebuild-wda")
    s = [x for x in samples if m["start"] <= x["t"] <= m["end"] + 1 and "cpu_busy_pct" in x]
    if not s:
        continue
    cores = [x["cpu_busy_pct"] * NCPU / 100 for x in s]
    wall = m["end"] - m["start"]
    dt = wall / len(s)
    cats = {}
    catmem = {}
    for x in s:
        if sum(x["cats"].values()) / 100 > x["cpu_busy_pct"] * NCPU / 100 * 1.3 + 1 or min(x["cats"].values() or [0]) < 0:
            x["cats"] = {}
        for k, v in x["cats"].items():
            cats[k] = cats.get(k, 0) + v / 100 / len(s)
        for k, v in x["catmem"].items():
            catmem[k] = max(catmem.get(k, 0), v)
    srt = sorted(cores)
    r = {
        "label": m["label"], "exit": m["exit"], "wall_s": round(wall, 1),
        "cpu_s": round(sum(cores) * dt), "mean_cores": round(statistics.mean(cores), 1),
        "p95_cores": round(srt[int(0.95 * (len(srt) - 1))], 1), "peak_cores": round(srt[-1], 1),
        "time_over_90pct_s": round(sum(dt for c in cores if c >= 0.9 * NCPU)),
        "peak_compressor_gb": max(x.get("compressor_gb", 0) for x in s),
        "min_unused_gb": min(x.get("unused_gb", 99) for x in s),
        "swapins": sum(x.get("swapins", 0) for x in s), "swapouts": sum(x.get("swapouts", 0) for x in s),
        "swap_used_mb_end": s[-1].get("swap_used_mb"),
        "cat_mean_cores": {k: round(v, 2) for k, v in sorted(cats.items(), key=lambda kv: -kv[1]) if v >= 0.05},
        "cat_peak_mem_gb": {k: v for k, v in sorted(catmem.items(), key=lambda kv: -kv[1]) if v >= 0.2},
        "series": [[round(x["t"] - m["start"], 1), round(c, 2), {k: round(v / 100, 2) for k, v in x["cats"].items() if v >= 5}, round(sum(x["catmem"].values()), 2), x.get("swapins", 0) + x.get("swapouts", 0)] for x, c in zip(s, cores)],
    }
    rows.append(r)
json.dump(rows, open(os.path.join(d, "..", "results.json"), "w"))
for r in rows:
    print(f'{r["label"]:34} exit={r["exit"]} wall={r["wall_s"]:6}s cpu={r["cpu_s"]:5}s mean={r["mean_cores"]:4} p95={r["p95_cores"]:4} peak={r["peak_cores"]:4} >90%={r["time_over_90pct_s"]:3}s compr={r["peak_compressor_gb"]} unused_min={r["min_unused_gb"]} swap i/o={r["swapins"]}/{r["swapouts"]}')
    print("   cores:", r["cat_mean_cores"])
    print("   mem:  ", r["cat_peak_mem_gb"])
