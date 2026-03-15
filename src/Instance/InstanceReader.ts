import { parse as parseJsonc } from "jsonc-parser";

import { INSTANCES_DIR } from "../Process/SystemContext.js";
import { parseInstanceMeta } from "../Config/DevcontainerConfig.js";
import { InstanceDiscoveryError } from "./errors.js";
import { FileManager } from "../File/FileManager.js";
import { Reporter } from "../Reporter.js";

export type InstanceMeta = {
  port?: string;
  env?: Record<string, string>;
};

export type DiscoveredInstance = {
  name: string;
  env: Record<string, string>;
};

type ParseInstanceMeta = typeof parseInstanceMeta;

type InstanceReaderDeps = {
  instancesDir: string;
  fileManager: FileManager;
  reporter: Reporter;
  parseInstanceMeta: ParseInstanceMeta;
};

export class InstanceReader {
  private readonly instancesDir: string;
  private readonly fileManager: FileManager;
  private readonly reporter: Reporter;
  private readonly parseInstanceMeta: ParseInstanceMeta;

  constructor(deps: Partial<InstanceReaderDeps> = {}) {
    this.instancesDir = deps.instancesDir ?? INSTANCES_DIR;
    this.fileManager = deps.fileManager ?? new FileManager();
    this.reporter = deps.reporter ?? new Reporter();
    this.parseInstanceMeta = deps.parseInstanceMeta ?? parseInstanceMeta;
  }

  public getInstanceDir(name: string): string {
    return this.fileManager.join(this.instancesDir, name);
  }

  public requireInstance(name: string): void {
    const instancePath = this.getInstanceDir(name);
    if (
      !this.fileManager.exists(instancePath) ||
      !this.fileManager.isDirectory(instancePath)
    ) {
      throw new InstanceDiscoveryError(`instance '${name}' does not exist`);
    }
  }

  public readInstanceMeta(instanceName: string): InstanceMeta | null {
    const instanceFile = this.fileManager.join(
      this.instancesDir,
      instanceName,
      "instance.json",
    );
    if (!this.fileManager.exists(instanceFile)) {
      return null;
    }

    try {
      const parsed = parseJsonc(this.fileManager.readTextFile(instanceFile));
      if (parsed === undefined) {
        return null;
      }
      return this.parseInstanceMeta(parsed);
    } catch {
      return null;
    }
  }

  public listDiscoveredInstances(): DiscoveredInstance[] {
    if (!this.fileManager.exists(this.instancesDir)) {
      return [];
    }

    const entries = this.fileManager.listDirectories(this.instancesDir);
    const discovered: DiscoveredInstance[] = [];

    for (const entry of entries) {
      const meta = this.readInstanceMeta(entry);
      if (!meta) {
        continue;
      }

      discovered.push({
        name: entry,
        env: meta.env || {},
      });
    }

    return discovered;
  }
}
