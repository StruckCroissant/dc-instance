import { INSTANCES_DIR, WORKSPACE_ROOT } from "../Process/SystemContext.js";
import {
  DevcontainerConfigService,
  DevcontainerConfigServiceBuilder,
} from "../Config/DevcontainerConfig.js";
import { InstanceSetupError } from "./errors.js";
import { FileManager } from "../File/FileManager.js";
import { InstanceReader } from "./InstanceReader.js";
import { DockerDriver } from "../Process/Driver/DockerDriver.js";
import { ProcessExecutor } from "../Process/ProcessExecutor.js";
import { Reporter } from "../Reporter.js";

export type AddInstanceOptions = {
  name: string;
  branch?: string;
  force?: boolean;
  envPairs?: string[];
};

export type ConfigInstanceOptions = {
  name: string;
  envPairs?: string[];
};

type InstanceWriterDeps = {
  instancesDir: string;
  workspaceRoot: string;
  executor: ProcessExecutor;
  docker: DockerDriver;
  fileManager: FileManager;
  reporter: Reporter;
  instanceReader: InstanceReader;
  configService: DevcontainerConfigService;
};

export class InstanceWriterBuilder {
  private instancesDir?: string;
  private workspaceRoot?: string;
  private executor?: ProcessExecutor;
  private docker?: DockerDriver;
  private fileManager?: FileManager;
  private reporter?: Reporter;
  private instanceReader?: InstanceReader;
  private configService?: DevcontainerConfigService;

  public withContext(config: {
    instancesDir: string;
    workspaceRoot: string;
  }): this {
    this.instancesDir = config.instancesDir;
    this.workspaceRoot = config.workspaceRoot;
    return this;
  }

  public withExecutor(executor: ProcessExecutor): this {
    this.executor = executor;
    return this;
  }

  public withDocker(docker: DockerDriver): this {
    this.docker = docker;
    return this;
  }

  public withFileManager(fileManager: FileManager): this {
    this.fileManager = fileManager;
    return this;
  }

  public withReporter(reporter: Reporter): this {
    this.reporter = reporter;
    return this;
  }

  public withReader(instanceReader: InstanceReader): this {
    this.instanceReader = instanceReader;
    return this;
  }

  public withConfigService(configService: DevcontainerConfigService): this {
    this.configService = configService;
    return this;
  }

  public build(): InstanceWriter {
    const reporter = this.reporter ?? new Reporter();
    const executor =
      this.executor ?? new ProcessExecutor(WORKSPACE_ROOT, reporter);
    const deps: InstanceWriterDeps = {
      instancesDir: this.instancesDir ?? INSTANCES_DIR,
      workspaceRoot: this.workspaceRoot ?? WORKSPACE_ROOT,
      executor,
      docker: this.docker ?? new DockerDriver(executor),
      fileManager: this.fileManager ?? new FileManager(),
      reporter,
      instanceReader: this.instanceReader ?? new InstanceReader(),
      configService:
        this.configService ?? new DevcontainerConfigServiceBuilder().build(),
    };

    return new InstanceWriter(deps);
  }
}

export class InstanceWriter {
  private readonly instancesDir: string;
  private readonly workspaceRoot: string;
  private readonly executor: ProcessExecutor;
  private readonly docker: DockerDriver;
  private readonly fileManager: FileManager;
  private readonly reporter: Reporter;
  private readonly instanceReader: InstanceReader;
  private readonly configService: DevcontainerConfigService;

  constructor(deps: InstanceWriterDeps) {
    this.instancesDir = deps.instancesDir;
    this.workspaceRoot = deps.workspaceRoot;
    this.executor = deps.executor;
    this.docker = deps.docker;
    this.fileManager = deps.fileManager;
    this.reporter = deps.reporter;
    this.instanceReader = deps.instanceReader;
    this.configService = deps.configService;
  }

  public async add(options: AddInstanceOptions): Promise<void> {
    const { name, branch = "", force = false, envPairs = [] } = options;

    if (!name) {
      throw new InstanceSetupError("name is required");
    }

    const instanceDir = this.fileManager.join(this.instancesDir, name);
    if (this.fileManager.exists(instanceDir)) {
      if (!force) {
        throw new InstanceSetupError(`instance '${name}' already exists`);
      }

      this.reporter.info(
        `Recreating instance '${this.reporter.styles.BOLD}${name}${this.reporter.styles.RESET}'...`,
      );
    }

    await this.writeInstance(instanceDir, name, force, [...envPairs]);

    const verb = force ? "Recreated" : "Created";
    this.reporter.success(
      `${verb} instance '${this.reporter.styles.BOLD}${name}${this.reporter.styles.RESET}'`,
    );

    if (branch) {
      this.reporter.info(
        `Checking out branch '${this.reporter.styles.BOLD}${branch}${this.reporter.styles.RESET}'...`,
      );

      const checkout = await this.executor.run(
        "git",
        ["-C", this.workspaceRoot, "checkout", branch],
        { captureOutput: true },
      );
      if (checkout.status !== 0) {
        await this.executor.run(
          "git",
          ["-C", this.workspaceRoot, "checkout", "-b", branch],
          {
            mustSucceed: true,
            errorMessage: `failed to checkout or create branch '${branch}'`,
          },
        );
      }

      this.reporter.success(
        `On branch '${this.reporter.styles.BOLD}${branch}${this.reporter.styles.RESET}'`,
      );
    }
  }

  public async recreate(options: RecreateInstanceOptions): Promise<void> {
    const { name, branch, envPairs = [] } = options;
    if (!name) {
      throw new InstanceSetupError("name is required");
    }

    this.instanceReader.requireInstance(name);
    await this.add({
      name,
      branch,
      envPairs,
      force: true,
    });
  }

  public async remove(name: string): Promise<void> {
    if (!name) {
      throw new InstanceSetupError("name is required");
    }

    this.instanceReader.requireInstance(name);

    const configPath = this.fileManager.join(
      this.instancesDir,
      name,
      "devcontainer.json",
    );
    const containerIds = await this.docker.ps(
      [`label=devcontainer.config_file=${configPath}`],
      { all: true },
    );
    if (containerIds.length > 0) {
      this.reporter.info(
        `Removing ${containerIds.length} container(s) for instance '${this.reporter.styles.BOLD}${name}${this.reporter.styles.RESET}'...`,
      );
      await this.docker.rm(containerIds);
    }

    this.fileManager.removeDirectory(this.instanceReader.getInstanceDir(name));
    this.reporter.success(
      `Removed instance '${this.reporter.styles.BOLD}${name}${this.reporter.styles.RESET}'`,
    );
  }

  public async computeConfig(
    options: ConfigInstanceOptions,
  ): Promise<Record<string, unknown>> {
    const { name, envPairs = [] } = options;

    if (!name) {
      throw new InstanceSetupError("name is required");
    }

    const baseConfig = this.configService.loadBaseConfig();
    const merged = this.configService.mergeOverrides(null, envPairs);
    const config = this.configService.buildConfig(baseConfig, name, {
      ...merged,
    });
    await this.configService.validateConfig(config);
    return config;
  }

  private async writeInstance(
    instanceDir: string,
    instanceName: string,
    force: boolean,
    pairs: string[],
  ): Promise<void> {
    const baseConfig = this.configService.loadBaseConfig();
    const existingMeta = force
      ? this.instanceReader.readInstanceMeta(instanceName)
      : null;
    const merged = this.configService.mergeOverrides(existingMeta, pairs);

    const env = { ...merged };
    const devcontainerConfig = this.configService.buildConfig(
      baseConfig,
      instanceName,
      env,
    );
    await this.configService.validateConfig(devcontainerConfig);

    this.fileManager.ensureDirectoryExists(instanceDir);
    this.fileManager.writeJsonFile(
      this.fileManager.join(instanceDir, "devcontainer.json"),
      devcontainerConfig,
    );
    this.fileManager.writeJsonFile(
      this.fileManager.join(instanceDir, "instance.json"),
      { env },
    );
  }
}

export type RecreateInstanceOptions = {
  name: string;
  branch?: string;
  envPairs?: string[];
};
