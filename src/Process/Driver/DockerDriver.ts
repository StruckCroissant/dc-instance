import { DependencyError } from "../errors.js";
import {
  ProcessExecutor,
  type CommandResult,
  type CommandOptions,
} from "../ProcessExecutor.js";

export class DockerDriver {
  private readonly executor: ProcessExecutor;

  constructor(executor: ProcessExecutor) {
    this.executor = executor;
  }

  public async ensureRunning(): Promise<void> {
    if (!this.executor.commandExists("docker")) {
      throw new DependencyError(
        "Docker CLI was not found. Install Docker and ensure 'docker' is on your PATH.",
      );
    }

    const result = await this.executor.run("docker", ["info"], {
      captureOutput: true,
    });
    if (result.status !== 0) {
      throw new DependencyError(
        "Docker daemon is not running. Start Docker and try again.",
      );
    }
  }

  public async ps(
    filters: string[],
    options?: { all?: boolean },
  ): Promise<string[]> {
    const args = ["ps"];
    if (options?.all) args.push("-a");
    for (const f of filters) {
      args.push("--filter", f);
    }
    args.push("--no-trunc", "--format", "{{.ID}}");

    const result = await this.executor.run("docker", args, {
      captureOutput: true,
    });
    if (result.status !== 0 || !result.stdout.trim()) {
      return [];
    }
    return result.stdout.trim().split("\n").filter(Boolean);
  }

  public async inspect(containerId: string, format: string): Promise<string> {
    const result = await this.executor.run(
      "docker",
      ["inspect", "--format", format, containerId],
      { captureOutput: true },
    );
    return result.stdout?.trim() || "";
  }

  public async rm(containerIds: string[]): Promise<void> {
    await this.executor.run("docker", ["rm", "-f", ...containerIds], {
      mustSucceed: true,
      captureOutput: true,
      captureStdout: true,
    });
  }
}
