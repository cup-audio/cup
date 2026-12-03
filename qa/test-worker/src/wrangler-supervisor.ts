import childProcess from "node:child_process";

const [command, ...args] = process.argv.slice(2);
if (command === undefined) {
  throw new Error("The Wrangler supervisor needs a command to run.");
}

const wrangler = childProcess.spawn(command, args, { stdio: ["ignore", "inherit", "inherit"] });

wrangler.on("exit", (code) => {
  process.exitCode = code ?? 1;
  process.stdin.destroy();
});

process.on("SIGTERM", () => {});

process.stdin.on("end", () => {
  process.kill(-process.pid, "SIGKILL");
});
process.stdin.resume();
