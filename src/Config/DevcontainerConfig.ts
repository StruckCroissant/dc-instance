import { deepmerge } from "deepmerge-ts";
import { parse as parseJsonc } from "jsonc-parser";
import { z } from "zod";

import { WORKSPACE_ROOT } from "../Process/SystemContext.js";
import { DevcontainerConfigError } from "./errors.js";
import { FileManager } from "../File/FileManager.js";
import {
  AjvSchemaValidator,
  AjvSchemaValidatorBuilder,
} from "./Driver/AjvSchemaValidator.js";

type BaseDevcontainerConfig = Record<string, unknown>;
const baseConfigSchema = z.record(z.string(), z.unknown());
const instanceMetaSchema = z.object({
  port: z.string().optional(),
  env: z.record(z.string(), z.string()).optional(),
});

function parseKeyValue(pair: string): { key: string; value: string } {
  const idx = pair.indexOf("=");
  if (idx <= 0) {
    throw new DevcontainerConfigError(
      `invalid environment variable '${pair}', expected KEY=VALUE format`,
    );
  }

  const key = pair.slice(0, idx);
  const value = pair.slice(idx + 1);
  return { key, value };
}

function shellSingleQuote(value: string): string {
  return `'${value.replace(/'/g, `"'"'`)}'`;
}

export function buildInitializeCommand(envMap: Record<string, string>): string {
  const lines: string[] = [];
  for (const [key, value] of Object.entries(envMap)) {
    lines.push(`${key}=${value}`);
  }

  if (lines.length === 0) {
    return ": > ${localWorkspaceFolder}/.env";
  }

  return `printf ${shellSingleQuote(`${lines.join("\n")}\\n`)} > \${localWorkspaceFolder}/.env`;
}

export function parseInstanceMeta(raw: unknown): {
  port?: string;
  env?: Record<string, string>;
} {
  try {
    return instanceMetaSchema.parse(raw);
  } catch {
    throw new DevcontainerConfigError("instance metadata could not be parsed");
  }
}

type DevcontainerConfigServiceDeps = {
  fileManager: FileManager;
  workspaceRoot: string;
  schemaValidator: AjvSchemaValidator;
};

export class DevcontainerConfigServiceBuilder {
  private fileManager?: FileManager;
  private workspaceRoot?: string;
  private schemaValidator?: AjvSchemaValidator;

  public withFileManager(fileManager: FileManager): this {
    this.fileManager = fileManager;
    return this;
  }

  public withWorkspaceRoot(workspaceRoot: string): this {
    this.workspaceRoot = workspaceRoot;
    return this;
  }

  public withSchemaValidator(schemaValidator: AjvSchemaValidator): this {
    this.schemaValidator = schemaValidator;
    return this;
  }

  public build(): DevcontainerConfigService {
    const fileManager = this.fileManager ?? new FileManager();
    const workspaceRoot = this.workspaceRoot ?? WORKSPACE_ROOT;

    return new DevcontainerConfigService({
      fileManager,
      workspaceRoot,
      schemaValidator:
        this.schemaValidator ??
        new AjvSchemaValidatorBuilder()
          .withFileManager(fileManager)
          .withWorkspaceRoot(workspaceRoot)
          .build(),
    });
  }
}

export class DevcontainerConfigService {
  private readonly fileManager: FileManager;
  private readonly workspaceRoot: string;
  private readonly schemaValidator: AjvSchemaValidator;

  constructor(deps: DevcontainerConfigServiceDeps) {
    this.fileManager = deps.fileManager;
    this.workspaceRoot = deps.workspaceRoot;
    this.schemaValidator = deps.schemaValidator;
  }

  public loadBaseConfig(): BaseDevcontainerConfig {
    const basePath = this.fileManager.join(
      this.workspaceRoot,
      ".devcontainer",
      "base.devcontainer.json",
    );
    if (!this.fileManager.exists(basePath)) {
      throw new DevcontainerConfigError(`base template not found: ${basePath}`);
    }

    try {
      return baseConfigSchema.parse(this.parseJsonFile(basePath));
    } catch {
      throw new DevcontainerConfigError(
        `base template is invalid: ${basePath}`,
      );
    }
  }

  public mergeOverrides(
    existingMeta: { port?: string; env?: Record<string, string> } | null,
    pairs: string[],
  ): Record<string, string> {
    const existing: Record<string, string> = {};
    if (existingMeta) {
      let validated;
      try {
        validated = instanceMetaSchema.parse(existingMeta);
      } catch {
        throw new DevcontainerConfigError("instance metadata is invalid");
      }
      if (validated.port) {
        existing.PORT = String(validated.port);
      }
      if (validated.env) {
        Object.assign(existing, validated.env);
      }
    }

    const incoming: Record<string, string> = {};
    for (const pair of pairs) {
      const { key, value } = parseKeyValue(pair);
      incoming[key] = value;
    }

    return deepmerge(existing, incoming);
  }

  public buildConfig(
    baseConfig: BaseDevcontainerConfig,
    instanceName: string,
    env: Record<string, string>,
  ): BaseDevcontainerConfig {
    return {
      ...baseConfig,
      name: `Vue Dev (${instanceName})`,
      initializeCommand: buildInitializeCommand(env),
      overrideCommand: true,
      userEnvProbe: "none",
    };
  }

  public async validateConfig(config: BaseDevcontainerConfig): Promise<void> {
    await this.schemaValidator.validate(config);
  }

  private parseJsonFile(filePath: string): unknown {
    const raw = this.fileManager.readTextFile(filePath);
    const parsed = parseJsonc(raw);
    if (parsed === undefined) {
      throw new DevcontainerConfigError(
        `failed to parse JSON file: ${filePath}`,
      );
    }
    return parsed;
  }
}
