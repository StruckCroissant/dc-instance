import Ajv, { type ErrorObject, type ValidateFunction } from "ajv";
import betterAjvErrors from "better-ajv-errors";
import { createHash } from "node:crypto";
import { parse as parseJsonc } from "jsonc-parser";

import { FileManager } from "../../File/FileManager.js";
import { WORKSPACE_ROOT } from "../../Process/SystemContext.js";
import { DevcontainerConfigError } from "../errors.js";

const SCHEMA_URL =
  "https://raw.githubusercontent.com/devcontainers/spec/main/schemas/devContainer.schema.json";
const SCHEMA_DIRECTORY_URL =
  "https://api.github.com/repos/devcontainers/spec/contents/schemas";
const SCHEMA_FETCH_TIMEOUT_MS = 8000;
const SCHEMA_CACHE_DIR = ["var", "cache", "devcontainer-spec-schemas"] as const;
const SCHEMA_CACHE_MANIFEST = "manifest.json";
const ROOT_SCHEMA_FILE = "devContainer.schema.json";

type GithubSchemaFile = {
  name: string;
  sha: string;
  download_url: string;
};

type SchemaCacheManifest = {
  hash: string;
  files: Array<{ name: string; sha: string }>;
};

type NormalizedSchemaUri = {
  resolvedUri: string;
  resourceUri: string;
  relativePath: string | null;
};

type AjvSchemaValidatorDeps = {
  fileManager: FileManager;
  workspaceRoot: string;
};

export class AjvSchemaValidatorBuilder {
  private fileManager?: FileManager;
  private workspaceRoot?: string;

  public withFileManager(fileManager: FileManager): this {
    this.fileManager = fileManager;
    return this;
  }

  public withWorkspaceRoot(workspaceRoot: string): this {
    this.workspaceRoot = workspaceRoot;
    return this;
  }

  public build(): AjvSchemaValidator {
    return new AjvSchemaValidator({
      fileManager: this.fileManager ?? new FileManager(),
      workspaceRoot: this.workspaceRoot ?? WORKSPACE_ROOT,
    });
  }
}

export class AjvSchemaValidator {
  private readonly fileManager: FileManager;
  private readonly workspaceRoot: string;
  private validator: ValidateFunction | null = null;

  constructor(deps: AjvSchemaValidatorDeps) {
    this.fileManager = deps.fileManager;
    this.workspaceRoot = deps.workspaceRoot;
  }

  public async validate(data: Record<string, unknown>): Promise<void> {
    const validate = await this.getValidator();
    if (!validate(data)) {
      const errors = (validate.errors ?? []) as ErrorObject[];
      const source = this.selectBestErrors(errors);
      const schema = validate.schema as Record<string, unknown>;

      const formatted = source
        .map((err) =>
          betterAjvErrors(schema, data, [err], { format: "cli", indent: 2 }),
        )
        .filter(Boolean)
        .join("\n");

      throw new DevcontainerConfigError(
        `generated config is invalid:\n${formatted || "schema validation failed"}`,
      );
    }
  }

  private selectBestErrors(errors: ErrorObject[]): ErrorObject[] {
    const nonOneOf = errors.filter((e) => e.keyword !== "oneOf");
    if (nonOneOf.length === 0) return errors.slice(0, 1);

    // Group errors by the top-level schema branch they originate from.
    // Each branch corresponds to one alternative in the root oneOf.
    const byBranch = new Map<string, ErrorObject[]>();
    for (const error of nonOneOf) {
      const match = error.schemaPath.match(/^#\/(oneOf\/\d+|definitions\/\w+)/);
      const branch = match ? match[1] : "root";
      const list = byBranch.get(branch) ?? [];
      list.push(error);
      byBranch.set(branch, list);
    }

    // "root" errors (not from any branch alternative) are always shown.
    const root = byBranch.get("root") ?? [];

    // Pick the branch(es) with the fewest errors — those are closest to
    // the user intended to write, producing the most actionable output.
    let min = Infinity;
    for (const [key, list] of byBranch) {
      if (key !== "root" && list.length < min) min = list.length;
    }

    const best: ErrorObject[] = [];
    for (const [key, list] of byBranch) {
      if (key !== "root" && list.length === min) best.push(...list);
    }

    return [...root, ...(best.length > 0 ? best : nonOneOf)];
  }

  private async getValidator(): Promise<ValidateFunction> {
    if (this.validator) {
      return this.validator;
    }

    const cacheDir = await this.ensureCachedSchemaDirectory();
    const localSchemaFiles = this.readLocalSchemaFiles(cacheDir);
    const schemaCache = new Map<string, Record<string, unknown>>();
    const schemaBase = SCHEMA_URL.substring(0, SCHEMA_URL.lastIndexOf("/") + 1);

    const ajv = new Ajv.default({
      loadSchema: async (uri: string) => {
        if (
          !uri.startsWith("http") &&
          !uri.startsWith("./") &&
          !uri.startsWith("../")
        ) {
          // Non-fetchable schemes (e.g. vscode://) — treat as permissive.
          return { type: "object" } as Record<string, unknown>;
        }

        const normalized = this.normalizeSchemaUri(uri, schemaBase);
        const cacheKey = normalized.resourceUri;

        const cached = schemaCache.get(cacheKey);
        if (cached) {
          return cached;
        }

        if (normalized.relativePath) {
          const localSchemaPath = this.fileManager.join(
            cacheDir,
            normalized.relativePath,
          );
          if (this.fileManager.exists(localSchemaPath)) {
            const schema = this.parseJsonFile(localSchemaPath) as Record<
              string,
              unknown
            >;
            schemaCache.set(cacheKey, schema);
            return schema;
          }
        }

        const schema = await this.fetchJson(normalized.resourceUri);
        schemaCache.set(cacheKey, schema);
        return schema;
      },
      strict: false,
      allErrors: true,
      validateSchema: false,
      validateFormats: false,
      logger: false,
    });

    const rootSchemaPath = this.fileManager.join(cacheDir, ROOT_SCHEMA_FILE);
    if (!this.fileManager.exists(rootSchemaPath)) {
      throw new DevcontainerConfigError(
        `schema cache missing root file: ${rootSchemaPath}`,
      );
    }

    const fetchedSchema = this.parseJsonFile(rootSchemaPath) as Record<
      string,
      unknown
    >;
    const schema =
      typeof fetchedSchema.$id === "string" &&
      fetchedSchema.$id.startsWith("http")
        ? fetchedSchema
        : { ...fetchedSchema, $id: SCHEMA_URL };

    for (const [fileName, localSchema] of localSchemaFiles) {
      if (fileName === ROOT_SCHEMA_FILE) {
        continue;
      }
      const schemaId = new URL(fileName, schemaBase).href;
      const withId =
        typeof localSchema.$id === "string" && localSchema.$id.length > 0
          ? localSchema
          : { ...localSchema, $id: schemaId };
      schemaCache.set(schemaId, withId);
      ajv.addSchema(withId, schemaId);
    }

    this.validator = await ajv.compileAsync(schema);
    return this.validator;
  }

  private readLocalSchemaFiles(
    cacheDir: string,
  ): Map<string, Record<string, unknown>> {
    const manifestPath = this.fileManager.join(cacheDir, SCHEMA_CACHE_MANIFEST);
    const manifest = this.readManifest(manifestPath);
    const result = new Map<string, Record<string, unknown>>();
    if (!manifest) {
      return result;
    }

    for (const file of manifest.files) {
      const schemaPath = this.fileManager.join(cacheDir, file.name);
      if (!this.fileManager.exists(schemaPath)) {
        continue;
      }
      const schema = this.parseJsonFile(schemaPath);
      if (schema && typeof schema === "object" && !Array.isArray(schema)) {
        result.set(file.name, schema as Record<string, unknown>);
      }
    }

    return result;
  }

  private normalizeSchemaUri(
    uri: string,
    schemaBase: string,
  ): NormalizedSchemaUri {
    const resolvedUri = uri.startsWith("http")
      ? uri
      : new URL(uri, schemaBase).href;
    const hashIndex = resolvedUri.indexOf("#");
    const resourceUri =
      hashIndex >= 0 ? resolvedUri.slice(0, hashIndex) : resolvedUri;

    let relativePath: string | null = null;
    if (!uri.startsWith("http")) {
      const localOnly = hashIndex >= 0 ? uri.slice(0, uri.indexOf("#")) : uri;
      relativePath = localOnly.replace(/^\.\//, "");
    }

    return { resolvedUri, resourceUri, relativePath };
  }

  private async ensureCachedSchemaDirectory(): Promise<string> {
    const cacheDir = this.fileManager.join(
      this.workspaceRoot,
      ...SCHEMA_CACHE_DIR,
    );
    this.fileManager.ensureDirectoryExists(cacheDir);

    const remoteFiles = await this.fetchSchemaDirectoryFiles();
    const remoteHash = this.computeDirectoryHash(remoteFiles);
    const manifestPath = this.fileManager.join(cacheDir, SCHEMA_CACHE_MANIFEST);
    const manifest = this.readManifest(manifestPath);

    if (
      manifest?.hash === remoteHash &&
      this.hasAllCachedFiles(cacheDir, remoteFiles)
    ) {
      return cacheDir;
    }

    for (const file of remoteFiles) {
      const schema = await this.fetchJson(file.download_url);
      this.fileManager.writeJsonFile(
        this.fileManager.join(cacheDir, file.name),
        schema,
      );
    }

    this.fileManager.writeJsonFile(manifestPath, {
      hash: remoteHash,
      files: remoteFiles.map((file) => ({ name: file.name, sha: file.sha })),
    });

    return cacheDir;
  }

  private readManifest(manifestPath: string): SchemaCacheManifest | null {
    if (!this.fileManager.exists(manifestPath)) {
      return null;
    }

    try {
      const parsed = this.parseJsonFile(manifestPath);
      if (!parsed || typeof parsed !== "object") {
        return null;
      }

      const hash = (parsed as { hash?: unknown }).hash;
      const files = (parsed as { files?: unknown }).files;
      if (typeof hash !== "string" || !Array.isArray(files)) {
        return null;
      }

      return {
        hash,
        files: files
          .filter(
            (entry): entry is { name: string; sha: string } =>
              !!entry &&
              typeof entry === "object" &&
              typeof (entry as { name?: unknown }).name === "string" &&
              typeof (entry as { sha?: unknown }).sha === "string",
          )
          .map((entry) => ({ name: entry.name, sha: entry.sha })),
      };
    } catch {
      return null;
    }
  }

  private hasAllCachedFiles(
    cacheDir: string,
    files: GithubSchemaFile[],
  ): boolean {
    return files.every((file) =>
      this.fileManager.exists(this.fileManager.join(cacheDir, file.name)),
    );
  }

  private async fetchSchemaDirectoryFiles(): Promise<GithubSchemaFile[]> {
    const payload = await this.fetchJsonValue(SCHEMA_DIRECTORY_URL);
    if (!Array.isArray(payload)) {
      throw new DevcontainerConfigError(
        "failed to fetch schema directory listing from GitHub",
      );
    }

    const files: GithubSchemaFile[] = [];
    for (const entry of payload) {
      if (!entry || typeof entry !== "object") {
        continue;
      }

      const name = (entry as { name?: unknown }).name;
      const sha = (entry as { sha?: unknown }).sha;
      const downloadUrl = (entry as { download_url?: unknown }).download_url;
      const type = (entry as { type?: unknown }).type;

      if (
        type === "file" &&
        typeof name === "string" &&
        name.endsWith(".json") &&
        typeof sha === "string" &&
        typeof downloadUrl === "string"
      ) {
        files.push({ name, sha, download_url: downloadUrl });
      }
    }

    if (files.length === 0) {
      throw new DevcontainerConfigError(
        "schema directory listing did not include any schema files",
      );
    }

    return files;
  }

  private computeDirectoryHash(files: GithubSchemaFile[]): string {
    const hasher = createHash("sha256");
    const material = files
      .map((file) => `${file.name}:${file.sha}`)
      .sort()
      .join("\n");
    hasher.update(material);
    return hasher.digest("hex");
  }

  private async fetchJson(url: string): Promise<Record<string, unknown>> {
    const payload = await this.fetchJsonValue(url);
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      throw new DevcontainerConfigError(
        `schema payload from ${url} was not a JSON object`,
      );
    }
    return payload as Record<string, unknown>;
  }

  private async fetchJsonValue(url: string): Promise<unknown> {
    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      SCHEMA_FETCH_TIMEOUT_MS,
    );

    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) {
        throw new DevcontainerConfigError(
          `failed to fetch schema from ${url}: ${res.status}`,
        );
      }
      return await res.json();
    } catch (error) {
      if (error instanceof DevcontainerConfigError) {
        throw error;
      }
      if (error instanceof Error && error.name === "AbortError") {
        throw new DevcontainerConfigError(
          `timed out fetching schema from ${url} after ${SCHEMA_FETCH_TIMEOUT_MS}ms`,
        );
      }

      const reason = error instanceof Error ? error.message : String(error);
      throw new DevcontainerConfigError(
        `failed to fetch schema from ${url}: ${reason}`,
      );
    } finally {
      clearTimeout(timeout);
    }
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
