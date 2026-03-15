import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

import { InstanceManager } from "../src/Instance/InstanceManager.js";
import { InstanceSetupError } from "../src/Instance/errors.js";

const mocks = vi.hoisted(() => ({
  add: vi.fn(),
  recreate: vi.fn(),
  remove: vi.fn(),
  computeConfig: vi.fn(),
  launch: vi.fn(),
  listDiscoveredInstances: vi.fn(),
  reportError: vi.fn(),
  warn: vi.fn(),
  log: vi.fn(),
  json: vi.fn(),
}));

describe("InstanceManager", () => {
  let manager: InstanceManager;
  let savedExitCode: number | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    savedExitCode = process.exitCode;
    process.exitCode = undefined;

    manager = new InstanceManager({
      writer: {
        add: mocks.add,
        recreate: mocks.recreate,
        remove: mocks.remove,
        computeConfig: mocks.computeConfig,
      } as any,
      launcher: {
        launch: mocks.launch,
      } as any,
      reader: {
        listDiscoveredInstances: mocks.listDiscoveredInstances,
      },
      reporter: {
        styles: {
          BOLD: "",
          CYAN: "",
          GREEN: "",
          DIM: "",
          RED: "",
          RESET: "",
          YELLOW: "",
        },
        reportError: mocks.reportError,
        warn: mocks.warn,
        log: mocks.log,
        json: mocks.json,
      } as any,
    });
  });

  afterEach(() => {
    process.exitCode = savedExitCode;
  });

  it("add() delegates to factory.add with options", async () => {
    const options = {
      name: "test",
      envPairs: ["PORT=3000"],
      branch: "main",
      force: false,
    };
    await manager.add(options);
    expect(mocks.add).toHaveBeenCalledWith(options);
  });

  it("recreate() delegates to factory.recreate with options", async () => {
    const options = { name: "test", envPairs: ["PORT=3000"], branch: "main" };
    await manager.recreate(options);
    expect(mocks.recreate).toHaveBeenCalledWith(options);
  });

  it("remove() delegates to factory.remove with name", async () => {
    await manager.remove("mytest");
    expect(mocks.remove).toHaveBeenCalledWith("mytest");
  });

  it("open() delegates to launcher.launch with name", async () => {
    await manager.open("mytest");
    expect(mocks.launch).toHaveBeenCalledWith("mytest");
  });

  it("list() with no instances calls warn", () => {
    mocks.listDiscoveredInstances.mockReturnValue([]);
    manager.list();
    expect(mocks.warn).toHaveBeenCalledWith(
      expect.stringContaining("No instances found"),
    );
  });

  it("list() with instances logs them via reporter.log", () => {
    mocks.listDiscoveredInstances.mockReturnValue([
      { name: "app1", env: { PORT: "3000" } },
      { name: "app2", env: {} },
    ]);
    manager.list();
    expect(mocks.log).toHaveBeenCalledWith(
      expect.stringContaining("Instances:"),
    );
    expect(mocks.log).toHaveBeenCalledWith(expect.stringContaining("app1"));
    expect(mocks.log).toHaveBeenCalledWith(expect.stringContaining("app2"));
  });

  it("run() catches DcError and calls reportError + sets process.exitCode", async () => {
    mocks.add.mockRejectedValue(new InstanceSetupError("something went wrong"));

    await manager.add({ name: "fail", envPairs: [] });

    expect(mocks.reportError).toHaveBeenCalledWith("something went wrong");
    expect(process.exitCode).toBe(1);
  });

  it("run() re-throws non-DcError errors", async () => {
    mocks.add.mockRejectedValue(new Error("unexpected"));
    await expect(manager.add({ name: "fail", envPairs: [] })).rejects.toThrow(
      "unexpected",
    );
  });

  it("config() delegates to writer.computeConfig and logs JSON", async () => {
    mocks.computeConfig.mockResolvedValue({
      name: "Vue Dev (test)",
      image: "node:20",
    });
    await manager.config({ name: "test", envPairs: ["PORT=3000"] });
    expect(mocks.computeConfig).toHaveBeenCalledWith({
      name: "test",
      envPairs: ["PORT=3000"],
    });
    expect(mocks.json).toHaveBeenCalledWith({
      name: "Vue Dev (test)",
      image: "node:20",
    });
  });
});
