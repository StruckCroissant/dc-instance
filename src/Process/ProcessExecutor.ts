import { spawn, spawnSync } from "node:child_process";
import readline from "node:readline";

import { CommandExecutionError } from "./errors.js";
import { Reporter } from "../Reporter.js";

export type CommandResult = {
  status: number | null;
  stdout: string;
  stderr: string;
};

export type CommandOptions = {
  cwd?: string;
  captureOutput?: boolean;
  captureStdout?: boolean;
  env?: NodeJS.ProcessEnv;
  mustSucceed?: boolean;
  errorMessage?: string;
};

export class ProcessExecutor {
  private readonly defaultCwd: string;
  private readonly reporter: Reporter;

  constructor(defaultCwd: string, reporter: Reporter = new Reporter()) {
    this.defaultCwd = defaultCwd;
    this.reporter = reporter;
  }

  public commandExists(command: string): boolean {
    const out = spawnSync("which", [command], { stdio: "ignore" });
    return out.status === 0;
  }

  public async run(
    command: string,
    args: string[],
    options: CommandOptions = {},
  ): Promise<CommandResult> {
    return new Promise((resolve, reject) => {
      const child = spawn(command, args, {
        cwd: options.cwd || this.defaultCwd,
        stdio: "pipe",
        env: options.env || process.env,
      });

      let stdout = "";
      let stderr = "";
      let exitCode: number | null = null;
      let pending = 3;

      function tryFinish() {
        if (--pending > 0) return;
        const result: CommandResult = { status: exitCode, stdout, stderr };
        if (options.mustSucceed && exitCode !== 0) {
          reject(
            new CommandExecutionError(
              options.errorMessage ||
                `command failed: ${command} ${args.join(" ")}`,
            ),
          );
        } else {
          resolve(result);
        }
      }

      const showStdout = !options.captureOutput && !options.captureStdout;
      const showStderr = !options.captureOutput;

      const rlOut = readline.createInterface({
        input: child.stdout,
        terminal: false,
      });
      rlOut.on("line", (line) => {
        stdout += line + "\n";
        if (showStdout) this.reporter.pipe(line);
      });
      rlOut.on("close", tryFinish);

      const rlErr = readline.createInterface({
        input: child.stderr,
        terminal: false,
      });
      rlErr.on("line", (line) => {
        stderr += line + "\n";
        if (showStderr) this.reporter.pipeError(line);
      });
      rlErr.on("close", tryFinish);

      child.on("close", (code) => {
        exitCode = code;
        tryFinish();
      });

      child.on("error", reject);
    });
  }
}
