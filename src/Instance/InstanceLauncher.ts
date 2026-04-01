import {
  INSTANCES_DIR,
  WORKSPACE_ROOT,
  isWslEnvironment,
} from "../Process/SystemContext.js";
import { InstanceOpenError } from "./errors.js";
import { FileManager } from "../File/FileManager.js";
import { InstanceReader } from "./InstanceReader.js";
import { DevcontainerDriver } from "../Process/Driver/DevcontainerDriver.js";
import { DockerDriver } from "../Process/Driver/DockerDriver.js";
import { ProcessExecutor } from "../Process/ProcessExecutor.js";
import { Reporter } from "../Reporter.js";

type InstanceLauncherDeps = {
  instancesDir: string;
  workspaceRoot: string;
  executor: ProcessExecutor;
  docker: DockerDriver;
  devcontainer: DevcontainerDriver;
  isWsl: boolean;
  instanceReader: InstanceReader;
  fileManager: FileManager;
  reporter: Reporter;
};

function extractMissingEnvironmentVariables(output: string): string[] {
  const patterns = [
    /required variable\s+([A-Z][A-Z0-9_]*)\s+is missing a value/gi,
    /variable\s+["']?([A-Z][A-Z0-9_]*)["']?\s+is not set/gi,
    /environment variable\s+["']?([A-Z][A-Z0-9_]*)["']?\s+is not set/gi,
    /(?<![A-Z0-9_])([A-Z][A-Z0-9_]*)=(?:<nil>)?(?![A-Z0-9_])/g,
  ];

  const missing = new Set<string>();
  for (const pattern of patterns) {
    for (const match of output.matchAll(pattern)) {
      if (match[1]) {
        missing.add(match[1]);
      }
    }
  }

  return Array.from(missing).sort();
}

export class InstanceLauncher {
  private readonly instancesDir: string;
  private readonly workspaceRoot: string;
  private readonly executor: ProcessExecutor;
  private readonly docker: DockerDriver;
  private readonly devcontainer: DevcontainerDriver;
  private readonly isWsl: boolean;
  private readonly instanceReader: InstanceReader;
  private readonly fileManager: FileManager;
  private readonly reporter: Reporter;

  constructor(deps: Partial<InstanceLauncherDeps> = {}) {
    const reporter = deps.reporter ?? new Reporter();
    const executor =
      deps.executor ?? new ProcessExecutor(WORKSPACE_ROOT, reporter);
    this.instancesDir = deps.instancesDir ?? INSTANCES_DIR;
    this.workspaceRoot = deps.workspaceRoot ?? WORKSPACE_ROOT;
    this.executor = executor;
    this.docker = deps.docker ?? new DockerDriver(executor);
    this.devcontainer = deps.devcontainer ?? new DevcontainerDriver(executor);
    this.isWsl = deps.isWsl ?? isWslEnvironment();
    this.instanceReader = deps.instanceReader ?? new InstanceReader();
    this.fileManager = deps.fileManager ?? new FileManager();
    this.reporter = reporter;
  }

  public async launch(name: string): Promise<void> {
    if (!name) {
      throw new InstanceOpenError("name is required");
    }

    this.instanceReader.requireInstance(name);
    await this.docker.ensureRunning();

    const configPath = this.fileManager.join(
      this.instancesDir,
      name,
      "devcontainer.json",
    );

    const running = await this.getRunningContainerId(configPath);
    if (running) {
      this.reporter.info(
        `Container for instance '${this.reporter.styles.BOLD}${name}${this.reporter.styles.RESET}' already running`,
      );
      await this.openVSCode(running.containerId, running.remoteWorkspace);
      return;
    }

    this.reporter.info(
      `Starting container for instance '${this.reporter.styles.BOLD}${name}${this.reporter.styles.RESET}'...`,
    );
    this.reporter.log(
      `Using config: ${configPath} & workspace: ${this.workspaceRoot}`,
    );

    const upResult = await this.devcontainer.up(configPath, this.workspaceRoot);
    const output = upResult.stdout || "";
    const errOutput = upResult.stderr || "";
    if (upResult.status !== 0) {
      const missingVariables = extractMissingEnvironmentVariables(
        output + errOutput,
      );
      if (missingVariables.length > 0) {
        throw new InstanceOpenError(
          `failed to start instance '${name}': required environment variables are missing: ${missingVariables.join(", ")}`,
        );
      }

      throw new InstanceOpenError(`failed to start instance '${name}'`);
    }

    const containerIdMatch = output.match(/"containerId":"([^"]+)/);
    const remoteWorkspaceMatch = output.match(
      /"remoteWorkspaceFolder":"([^"]+)/,
    );
    const containerId = containerIdMatch ? containerIdMatch[1] : "";
    const remoteWorkspace = remoteWorkspaceMatch
      ? remoteWorkspaceMatch[1]
      : "/app";

    if (!containerId) {
      throw new InstanceOpenError(
        "Could not parse containerId from devcontainer up output",
      );
    }

    this.reporter.success(
      `Container started: ${this.reporter.styles.DIM}${containerId}${this.reporter.styles.RESET}`,
    );

    await this.openVSCode(containerId, remoteWorkspace);
  }

  private async getRunningContainerId(
    configPath: string,
  ): Promise<{ containerId: string; remoteWorkspace: string } | null> {
    const ids = await this.docker.ps([
      `label=devcontainer.config_file=${configPath}`,
    ]);

    const containerId = ids[0];
    if (!containerId) {
      return null;
    }

    const remoteWorkspace =
      (await this.docker.inspect(containerId, "{{.Config.WorkingDir}}")) ||
      "/app";

    return { containerId, remoteWorkspace };
  }

  private async openVSCode(
    containerId: string,
    remoteWorkspace: string,
  ): Promise<void> {
    const hex = Buffer.from(containerId, "utf8").toString("hex");
    const workspacePath = remoteWorkspace || "/app";
    const folderUri = `vscode-remote://attached-container+${hex}${workspacePath}`;

    if (this.isWsl && this.executor.commandExists("cmd.exe")) {
      this.reporter.info("Opening VS Code on Windows host...");
      await this.executor.run("cmd.exe", [
        "/c",
        "code",
        "--new-window",
        "--folder-uri",
        folderUri,
      ]);
    } else if (this.executor.commandExists("code")) {
      this.reporter.info("Opening VS Code...");
      await this.executor.run("code", [
        "--new-window",
        "--folder-uri",
        folderUri,
      ]);
    } else {
      this.reporter.warn(
        "'code' CLI not found - VS Code will not be opened automatically.",
      );
      this.reporter.warn(
        "Ensure VS Code is installed and 'code' is on your Windows PATH.",
      );
      this.reporter.log(
        `  Attach manually: ${this.reporter.styles.DIM}Dev Containers: Attach to Running Container${this.reporter.styles.RESET} -> ${containerId}`,
      );
    }
  }
}
