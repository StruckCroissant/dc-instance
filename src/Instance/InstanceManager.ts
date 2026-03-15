import { isDcError } from "../errors.js";
import { InstanceReader, type DiscoveredInstance } from "./InstanceReader.js";
import { InstanceLauncher } from "./InstanceLauncher.js";
import {
  type AddInstanceOptions,
  type RecreateInstanceOptions,
  type ConfigInstanceOptions,
  type InstanceWriter,
} from "./InstanceWriter.js";
import { Reporter } from "../Reporter.js";

type InstanceWriterLike = Pick<
  InstanceWriter,
  "add" | "recreate" | "remove" | "computeConfig"
>;
type InstanceLauncherLike = Pick<InstanceLauncher, "launch">;
type InstanceReaderLike = {
  listDiscoveredInstances: () => DiscoveredInstance[];
};

type InstanceManagerDeps = {
  writer: InstanceWriterLike;
  launcher: InstanceLauncherLike;
  reader: InstanceReaderLike;
  reporter: Reporter;
};

export class InstanceManager {
  private readonly writer: InstanceWriterLike;
  private readonly launcher: InstanceLauncherLike;
  private readonly reader: InstanceReaderLike;
  private readonly reporter: Reporter;

  constructor(deps: InstanceManagerDeps) {
    this.writer = deps.writer;
    this.launcher = deps.launcher;
    this.reader = deps.reader;
    this.reporter = deps.reporter;
  }

  public async add(options: AddInstanceOptions): Promise<void> {
    await this.run(() => this.writer.add(options));
  }

  public async recreate(options: RecreateInstanceOptions): Promise<void> {
    await this.run(() => this.writer.recreate(options));
  }

  public async remove(name: string): Promise<void> {
    await this.run(() => this.writer.remove(name));
  }

  public async open(name: string): Promise<void> {
    await this.run(() => this.launcher.launch(name));
  }

  public list(): void {
    void this.run(() => Promise.resolve(this.listImpl()));
  }

  public async config(options: ConfigInstanceOptions): Promise<void> {
    await this.run(async () => {
      const config = await this.writer.computeConfig(options);
      this.reporter.json(config);
    });
  }

  private listImpl(): void {
    const instances = this.reader.listDiscoveredInstances();
    if (instances.length === 0) {
      this.reporter.warn(
        `No instances found. Use ${this.reporter.styles.BOLD}dc add <name> [--env K=V]...${this.reporter.styles.RESET} to create one.`,
      );
      return;
    }

    this.reporter.log(
      `${this.reporter.styles.BOLD}Instances:${this.reporter.styles.RESET}`,
    );
    for (const instance of instances) {
      const envPairs = Object.entries(instance.env).map(
        ([k, v]) => `${k}=${v}`,
      );
      const extra =
        envPairs.length > 0
          ? `  ${this.reporter.styles.DIM}(${envPairs.join(", ")})${this.reporter.styles.RESET}`
          : "";
      this.reporter.log(
        `  ${this.reporter.styles.CYAN}${this.reporter.styles.BOLD}${instance.name}${this.reporter.styles.RESET}${extra}`,
      );
    }
  }

  private async run(action: () => Promise<void>): Promise<void> {
    try {
      await action();
    } catch (error) {
      if (isDcError(error)) {
        this.reporter.reportError(error.message);
        process.exitCode = 1;
        return;
      }

      throw error;
    }
  }
}
