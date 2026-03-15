import { DependencyError } from "../errors.js";
import { ProcessExecutor, type CommandResult } from "../ProcessExecutor.js";

export class DevcontainerDriver {
  private readonly executor: ProcessExecutor;

  constructor(executor: ProcessExecutor) {
    this.executor = executor;
  }

  public isAvailable(): boolean {
    return this.executor.commandExists("devcontainer");
  }

  public async up(
    configPath: string,
    workspaceFolder: string,
  ): Promise<CommandResult> {
    if (!this.isAvailable()) {
      throw new DependencyError("Could not find 'devcontainer' CLI");
    }

    return this.executor.run(
      "devcontainer",
      ["up", "--config", configPath, "--workspace-folder", workspaceFolder],
      { captureStdout: true },
    );
  }
}
