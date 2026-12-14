import { spawn } from "node:child_process";
import { constants } from "node:os";

export function launch(
  bin: string,
  args: string[],
  cwd?: string,
): Promise<number> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: "inherit", cwd });
    const forward = (signal: NodeJS.Signals) => child.kill(signal);
    const interrupt = () => forward("SIGINT");
    const terminate = () => forward("SIGTERM");
    process.on("SIGINT", interrupt);
    process.on("SIGTERM", terminate);
    child.once("error", reject);
    child.once("close", (code, signal) => {
      process.off("SIGINT", interrupt);
      process.off("SIGTERM", terminate);
      resolve(code ?? (signal ? 128 + constants.signals[signal] : 1));
    });
  });
}

export const runScriptWithBash = (file: string, args: string[]) =>
  launch("bash", [file, ...args]);
