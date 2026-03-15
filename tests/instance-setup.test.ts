import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const mocks = vi.hoisted(() => {
  return {
    INSTANCES_DIR: "",
    WORKSPACE_ROOT: "",
  };
});

vi.mock("../src/Process/SystemContext.js", () => ({
  get INSTANCES_DIR() {
    return mocks.INSTANCES_DIR;
  },
  get WORKSPACE_ROOT() {
    return mocks.WORKSPACE_ROOT;
  },
}));

vi.mock("../src/Process/ProcessExecutor.js", () => ({
  ProcessExecutor: class {
    async run() {
      return { status: 0, stdout: "", stderr: "" };
    }
    commandExists() {
      return true;
    }
  },
}));

vi.mock("../src/Process/Driver/DockerDriver.js", () => ({
  DockerDriver: class {
    async ps() {
      return [];
    }
    async rm() {}
    async ensureRunning() {}
    async inspect() {
      return "";
    }
  },
}));

vi.mock("../src/Config/DevcontainerConfig.js", () => {
  class MockDevcontainerConfigService {
    loadBaseConfig() {
      return { image: "node:20" };
    }
    mergeOverrides(_existing: unknown, pairs: string[]) {
      const result: Record<string, string> = {};
      for (const pair of pairs) {
        const idx = pair.indexOf("=");
        if (idx > 0) {
          result[pair.slice(0, idx)] = pair.slice(idx + 1);
        }
      }
      return result;
    }
    buildConfig(
      base: Record<string, unknown>,
      name: string,
      env: Record<string, string>,
    ) {
      return {
        ...base,
        name: `Vue Dev (${name})`,
        initializeCommand: `echo ${JSON.stringify(env)}`,
      };
    }
    async validateConfig() {}
  }
  return {
    DevcontainerConfigService: MockDevcontainerConfigService,
    DevcontainerConfigServiceBuilder: class {
      withFileManager() {
        return this;
      }
      withWorkspaceRoot() {
        return this;
      }
      build() {
        return new MockDevcontainerConfigService();
      }
    },
    parseInstanceMeta: (raw: unknown) => raw,
  };
});

import { InstanceReader } from "../src/Instance/InstanceReader.js";
import { InstanceWriterBuilder } from "../src/Instance/InstanceWriter.js";
import { InstanceSetupError } from "../src/Instance/errors.js";
import { Reporter } from "../src/Reporter.js";

let tmpDir: string;
let writer: ReturnType<InstanceWriterBuilder["build"]>;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dc-setup-test-"));
  mocks.INSTANCES_DIR = tmpDir;
  mocks.WORKSPACE_ROOT = tmpDir;
  writer = new InstanceWriterBuilder()
    .withReporter(new Reporter())
    .withReader(new InstanceReader())
    .build();
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

describe("InstanceWriter.add", () => {
  it("throws InstanceSetupError when name is empty", async () => {
    await expect(writer.add({ name: "" })).rejects.toThrow(InstanceSetupError);
  });

  it("creates instance directory with devcontainer.json and instance.json", async () => {
    await writer.add({ name: "test-app" });

    const instanceDir = path.join(tmpDir, "test-app");
    expect(fs.existsSync(instanceDir)).toBe(true);
    expect(fs.existsSync(path.join(instanceDir, "devcontainer.json"))).toBe(
      true,
    );
    expect(fs.existsSync(path.join(instanceDir, "instance.json"))).toBe(true);
  });

  it("throws when instance already exists and force is false", async () => {
    fs.mkdirSync(path.join(tmpDir, "existing"));
    await expect(writer.add({ name: "existing" })).rejects.toThrow(
      InstanceSetupError,
    );
  });

  it("succeeds with force when instance exists", async () => {
    fs.mkdirSync(path.join(tmpDir, "redo"));
    await expect(
      writer.add({ name: "redo", force: true }),
    ).resolves.not.toThrow();

    const instanceDir = path.join(tmpDir, "redo");
    expect(fs.existsSync(path.join(instanceDir, "devcontainer.json"))).toBe(
      true,
    );
    expect(fs.existsSync(path.join(instanceDir, "instance.json"))).toBe(true);
  });
});

describe("InstanceWriter.remove", () => {
  it("throws when name is empty", async () => {
    await expect(writer.remove("")).rejects.toThrow(InstanceSetupError);
  });

  it("removes the instance directory", async () => {
    const dir = path.join(tmpDir, "to-remove");
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, "instance.json"), "{}");

    await writer.remove("to-remove");
    expect(fs.existsSync(dir)).toBe(false);
  });
});

describe("InstanceWriter.recreate", () => {
  it("throws when name is empty", async () => {
    await expect(writer.recreate({ name: "" })).rejects.toThrow(
      InstanceSetupError,
    );
  });
});
