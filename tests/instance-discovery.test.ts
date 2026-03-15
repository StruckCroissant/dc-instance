import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const mocks = vi.hoisted(() => {
  return {
    INSTANCES_DIR: "",
  };
});

vi.mock("../src/Process/SystemContext.js", () => ({
  get INSTANCES_DIR() {
    return mocks.INSTANCES_DIR;
  },
}));

vi.mock("../src/Config/DevcontainerConfig.js", () => ({
  parseInstanceMeta: (raw: unknown) => raw,
}));

import { InstanceReader } from "../src/Instance/InstanceReader.js";
import { InstanceDiscoveryError } from "../src/Instance/errors.js";

let tmpDir: string;
let discovery: InstanceReader;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dc-test-"));
  mocks.INSTANCES_DIR = tmpDir;
  discovery = new InstanceReader();
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

describe("getInstanceDir", () => {
  it("returns INSTANCES_DIR + name", () => {
    const result = discovery.getInstanceDir("myapp");
    expect(result).toBe(path.join(tmpDir, "myapp"));
  });
});

describe("requireInstance", () => {
  it("throws InstanceDiscoveryError when instance does not exist", () => {
    expect(() => discovery.requireInstance("nonexistent")).toThrow(
      InstanceDiscoveryError,
    );
  });

  it("succeeds when directory exists", () => {
    fs.mkdirSync(path.join(tmpDir, "exists"));
    expect(() => discovery.requireInstance("exists")).not.toThrow();
  });
});

describe("readInstanceMeta", () => {
  it("returns null when no instance.json exists", () => {
    fs.mkdirSync(path.join(tmpDir, "empty"));
    expect(discovery.readInstanceMeta("empty")).toBeNull();
  });

  it("returns parsed meta when valid", () => {
    const dir = path.join(tmpDir, "valid");
    fs.mkdirSync(dir);
    fs.writeFileSync(
      path.join(dir, "instance.json"),
      JSON.stringify({ env: { FOO: "bar" } }),
    );
    const meta = discovery.readInstanceMeta("valid");
    expect(meta).toEqual({ env: { FOO: "bar" } });
  });

  it("returns null for invalid JSON content", () => {
    const dir = path.join(tmpDir, "bad");
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, "instance.json"), "");
    expect(discovery.readInstanceMeta("bad")).toBeNull();
  });
});

describe("listDiscoveredInstances", () => {
  it("returns empty array when INSTANCES_DIR does not exist", () => {
    mocks.INSTANCES_DIR = path.join(tmpDir, "does-not-exist");
    discovery = new InstanceReader();
    expect(discovery.listDiscoveredInstances()).toEqual([]);
  });

  it("returns empty when no valid instances", () => {
    // Directory with a file (not a directory) — should be filtered out
    fs.writeFileSync(path.join(tmpDir, "not-a-dir"), "x");
    expect(discovery.listDiscoveredInstances()).toEqual([]);
  });

  it("returns discovered instances with env", () => {
    const dir1 = path.join(tmpDir, "app1");
    fs.mkdirSync(dir1);
    fs.writeFileSync(
      path.join(dir1, "instance.json"),
      JSON.stringify({ env: { A: "1" } }),
    );

    const dir2 = path.join(tmpDir, "app2");
    fs.mkdirSync(dir2);
    fs.writeFileSync(
      path.join(dir2, "instance.json"),
      JSON.stringify({ env: { B: "2" } }),
    );

    const result = discovery.listDiscoveredInstances();
    const sorted = result.sort((a, b) => a.name.localeCompare(b.name));
    expect(sorted).toEqual([
      { name: "app1", env: { A: "1" } },
      { name: "app2", env: { B: "2" } },
    ]);
  });
});
