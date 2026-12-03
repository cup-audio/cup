import childProcess from "node:child_process";
import process from "node:process";

export type StartTimeLookup = (pid: number) => string | undefined;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const START_TIME_LINE =
  /^\s*(\d+)\s+[A-Z][a-z]{2}\s+([A-Z][a-z]{2})\s+(\d{1,2})\s+(\d{2}):(\d{2}):(\d{2})\s+(\d{4})\s*$/u;

export async function readProcessStartTimes(): Promise<StartTimeLookup> {
  const stdout = await new Promise<string>((resolve, reject) => {
    childProcess.execFile(
      "ps",
      ["-axo", "pid=,lstart="],
      { env: { ...process.env, LC_ALL: "C" }, maxBuffer: 16 * 1024 * 1024 },
      (error, output) => (error === null ? resolve(output) : reject(error)),
    );
  });
  return parseProcessStartTimes(stdout);
}

export function parseProcessStartTimes(stdout: string): StartTimeLookup {
  const startTimes = new Map<number, string>();
  for (const line of stdout.split("\n")) {
    if (line.trim() === "") {
      continue;
    }
    const match = START_TIME_LINE.exec(line);
    const month = match === null ? -1 : MONTHS.indexOf(match[2] ?? "");
    if (match === null || month === -1) {
      throw new TypeError(`\`ps\` printed a line without a process ID and start time: ${line}`);
    }
    const [, pid, , day = "", hours = "", minutes = "", seconds = "", year = ""] = match;
    const startedAt = `${year}${String(month + 1).padStart(2, "0")}${day.padStart(2, "0")}${hours}${minutes}${seconds}`;
    startTimes.set(Number(pid), startedAt);
  }
  return (pid) => startTimes.get(pid);
}
