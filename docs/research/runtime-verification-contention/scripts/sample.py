import json, re, subprocess, sys, time

out_path = sys.argv[1]
NCPU = 14

CATS = [
    ("docker-vm", re.compile(r"com\.apple\.Virtualization|com\.docker|vpnkit|docker")),
    ("android-emulator", re.compile(r"qemu-system|emulator|crashpad_handler|netsimd")),
    ("ios-simulator", re.compile(r"launchd_sim|CoreSimulator|SimulatorTrampoline|simdiskimaged|Simulator")),
    ("xcodebuild-wda", re.compile(r"xcodebuild|XCBBuildService|swift-frontend|clang|^ld$|xctest|WebDriverAgent|IBAgent|actool|ibtool")),
    ("gradle-java", re.compile(r"java|gradle|kotlin|aapt")),
    ("adb-appium", re.compile(r"adb|appium|chromedriver")),
    ("esbuild", re.compile(r"^esbuild")),
    ("workerd-wrangler", re.compile(r"workerd|wrangler")),
    ("playwright-browsers", re.compile(r"Chromium|Chrome for Testing|headless_shell|pw_run")),
    ("node", re.compile(r"^node|vitest|turbo|pnpm|playwright")),
    ("macos", re.compile(r"kernel_task|WindowServer|mds|mdworker|spotlight|launchd$|logd|cfprefsd|trustd|syspolicyd|XprotectService|fseventsd|backupd")),
]


def categorize(pid, procs, cache):
    if pid in cache:
        return cache[pid]
    chain = []
    p = pid
    seen = set()
    while p in procs and p not in seen and p > 1:
        seen.add(p)
        chain.append(procs[p]["cmd"])
        p = procs[p]["ppid"]
    cat = "other"
    # most specific ancestor category wins: check each category against the whole chain in priority order
    for name, rx in CATS:
        if any(rx.search(c) for c in chain[:1]):
            cat = name
            break
    else:
        for name, rx in CATS[:5]:
            if any(rx.search(c) for c in chain[1:]):
                cat = name
                break
    cache[pid] = cat
    return cat


def full_commands():
    out = subprocess.run(["ps", "-axo", "pid=,ppid=,comm="], capture_output=True, text=True).stdout
    procs = {}
    for line in out.splitlines():
        parts = line.strip().split(None, 2)
        if len(parts) == 3:
            procs[int(parts[0])] = {"ppid": int(parts[1]), "cmd": parts[2].rsplit("/", 1)[-1]}
    return procs


def mem_bytes(s):
    m = re.match(r"([\d.]+)([BKMGT])?", s)
    if not m:
        return 0
    return float(m.group(1)) * {"B": 1, "K": 1024, "M": 1024**2, "G": 1024**3, "T": 1024**4, None: 1}[m.group(2)]


def swap_used_mb():
    s = subprocess.run(["sysctl", "-n", "vm.swapusage"], capture_output=True, text=True).stdout
    m = re.search(r"used = ([\d.]+)M", s)
    return float(m.group(1)) if m else None


top = subprocess.Popen(
    ["top", "-l", "0", "-s", "1", "-o", "cpu", "-n", "300", "-stats", "pid,ppid,cpu,mem,command"],
    stdout=subprocess.PIPE, text=True, bufsize=1,
)
f = open(out_path, "a", buffering=1)
import signal
signal.signal(signal.SIGTERM, lambda *a: (top.kill(), sys.exit(0)))
block = []
first = True


def flush(block):
    global first
    sample = {"t": time.time(), "cats": {}, "catmem": {}, "top": []}
    rows = []
    for line in block:
        if line.startswith("CPU usage:"):
            m = re.findall(r"([\d.]+)% (\w+)", line)
            d = {k: float(v) for v, k in m}
            sample["cpu_busy_pct"] = round(100 - d.get("idle", 0), 1)
        elif line.startswith("PhysMem:"):
            m = re.search(r"([\d.]+[BKMGT]) used .*?([\d.]+[BKMGT]) wired.*?([\d.]+[BKMGT]) compressor.*?([\d.]+[BKMGT]) unused", line)
            if m:
                sample["mem_used_gb"] = round(mem_bytes(m.group(1)) / 1024**3, 2)
                sample["wired_gb"] = round(mem_bytes(m.group(2)) / 1024**3, 2)
                sample["compressor_gb"] = round(mem_bytes(m.group(3)) / 1024**3, 2)
                sample["unused_gb"] = round(mem_bytes(m.group(4)) / 1024**3, 2)
        elif line.startswith("VM:"):
            m = re.search(r"(\d+)\((\d+)\) swapins, (\d+)\((\d+)\) swapouts", line)
            if m:
                sample["swapins"] = int(m.group(2))
                sample["swapouts"] = int(m.group(4))
        elif line.startswith("Load Avg:"):
            sample["load1"] = float(line.split()[2].rstrip(","))
        else:
            parts = line.split(None, 4)
            if len(parts) == 5 and parts[0].isdigit():
                try:
                    rows.append((int(parts[0]), int(parts[1]), float(parts[2]), mem_bytes(parts[3].rstrip("+-")), parts[4].strip()))
                except ValueError:
                    pass
    if first:
        first = False
        return
    procs = full_commands()
    for pid, ppid, cpu, mem, cmd in rows:
        procs.setdefault(pid, {"ppid": ppid, "cmd": cmd})
    cache = {}
    for pid, ppid, cpu, mem, cmd in rows:
        c = categorize(pid, procs, cache)
        sample["cats"][c] = round(sample["cats"].get(c, 0) + cpu, 1)
        sample["catmem"][c] = round(sample["catmem"].get(c, 0) + mem / 1024**3, 2)
    sample["top"] = [[procs.get(p, {"cmd": c})["cmd"][:40], cpu] for p, _, cpu, _, c in sorted(rows, key=lambda r: -r[2])[:6]]
    sample["swap_used_mb"] = swap_used_mb()
    f.write(json.dumps(sample) + "\n")


for line in top.stdout:
    if line.startswith("Processes:") and block:
        flush(block)
        block = []
    block.append(line)
