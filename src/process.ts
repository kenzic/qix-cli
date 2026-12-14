import { spawn } from "node:child_process";
import { constants } from "node:os";

export function launch(
  bin: string,
  args: string[],
  cwd?: string,
): Promise<number> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: "inherit", cwd });
    // The terminal signals the entire foreground group, including the child.
    // Wait for its trap/exit status without sending a second interrupt.
    const ignore = () => {};
    const terminate = () => child.kill("SIGTERM");
    const hangup = () => child.kill("SIGHUP");
    process.on("SIGINT", ignore);
    process.on("SIGQUIT", ignore);
    process.on("SIGTERM", terminate);
    process.on("SIGHUP", hangup);
    child.once("error", reject);
    child.once("close", (code, signal) => {
      process.off("SIGINT", ignore);
      process.off("SIGQUIT", ignore);
      process.off("SIGTERM", terminate);
      process.off("SIGHUP", hangup);
      resolve(code ?? (signal ? 128 + constants.signals[signal] : 1));
    });
  });
}

export const runScriptWithBash = (file: string, args: string[]) =>
  launch("bash", [file, ...args]);
