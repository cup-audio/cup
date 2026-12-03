import json, statistics

rows = {r["label"]: r for r in json.load(open("/Users/pkerschbaum/workspace/cup/.amp/in/profiling/results.json"))}
SUITES = [
    ("Web app component tests", ["components-1", "components-2", "components-3"]),
    ("App E2E", ["app-e2e-1", "app-e2e-2", "app-e2e-3"]),
    ("Unit tests, other packages", ["unit-tests-1", "unit-tests-2", "unit-tests-3"]),
    ("Mobile E2E, both platforms", ["mobile-both-1"]),
    ("iOS mobile E2E", ["ios-1"]),
    ("Android mobile E2E", ["android-1"]),
    ("Source-material E2E", ["source-material-e2e-1", "source-material-e2e-2", "source-material-e2e-3"]),
    ("App E2E during mobile E2E", ["contention-app-e2e-plus-mobile"]),
    ("Idle Mac", ["idle"]),
]
NAMES = {"docker-vm": "Docker VM", "android-emulator": "Android emulator", "ios-simulator": "iOS simulator", "esbuild": "esbuild", "node": "Node", "workerd-wrangler": "workerd", "xcodebuild-wda": "xcodebuild", "gradle-java": "Gradle", "macos": "macOS", "other": "other apps"}
out = []
for name, labels in SUITES:
    rs = [rows[l] for l in labels if l in rows]
    if not rs:
        continue
    cats = {}
    for r in rs:
        for k, v in r["cat_mean_cores"].items():
            cats[k] = cats.get(k, 0) + v / len(rs)
    top_cat = max((k for k in cats if k not in ("other", "macos")), key=lambda k: cats[k], default="other")
    best = rs[0]
    series = best["series"]
    step = max(1, len(series) // 150)
    out.append({
        "name": name, "runs": len(rs), "passed": sum(1 for r in rs if r["exit"] == 0),
        "wall": [r["wall_s"] for r in rs],
        "cpu_s": round(statistics.mean(r["cpu_s"] for r in rs)),
        "mean": round(statistics.mean(r["mean_cores"] for r in rs), 1),
        "p95": round(max(r["p95_cores"] for r in rs), 1),
        "over90": round(statistics.mean(r["time_over_90pct_s"] for r in rs)),
        "main": NAMES.get(top_cat, top_cat), "main_cores": round(cats.get(top_cat, 0), 1),
        "main_mem": max(r["cat_peak_mem_gb"].get(top_cat, 0) for r in rs),
        "compressor": max(r["peak_compressor_gb"] for r in rs),
        "swapouts": max(r["swapouts"] for r in rs),
        "t": [s[0] for s in series[::step]], "cores": [s[1] for s in series[::step]],
    })
html = open("/Users/pkerschbaum/workspace/cup/.amp/in/profiling/view.template.html").read().replace("__DATA__", json.dumps(out))
open("/Users/pkerschbaum/workspace/cup/.amp/in/profiling/view.html", "w").write(html)
print(len(html))
for o in out:
    print({k: v for k, v in o.items() if k not in ("t", "cores")})
