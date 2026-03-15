import { describe, it, expect, vi, afterEach } from "vitest";
import {
  WORKSPACE_ROOT,
  INSTANCES_DIR,
  isWslEnvironment,
} from "../src/Process/SystemContext.js";
import { ProcessExecutor } from "../src/Process/ProcessExecutor.js";
import { DockerDriver } from "../src/Process/Driver/DockerDriver.js";
import { Reporter } from "../src/Reporter.js";
import { CommandExecutionError } from "../src/Process/errors.js";

const reporter = new Reporter();
const executor = new ProcessExecutor(WORKSPACE_ROOT);

afterEach(() => {
  vi.restoreAllMocks();
});

describe("WORKSPACE_ROOT and INSTANCES_DIR", () => {
  it("WORKSPACE_ROOT is a string ending with the repo directory", () => {
    expect(typeof WORKSPACE_ROOT).toBe("string");
    expect(WORKSPACE_ROOT).toMatch(/ai-test$/);
  });

  it("INSTANCES_DIR ends with '.devcontainer/instances'", () => {
    expect(INSTANCES_DIR).toMatch(/\.devcontainer\/instances$/);
  });
});

describe("styles", () => {
  it("has all expected keys", () => {
    const expectedKeys = [
      "BOLD",
      "CYAN",
      "GREEN",
      "DIM",
      "RED",
      "RESET",
      "YELLOW",
    ];
    for (const key of expectedKeys) {
      expect(reporter.styles).toHaveProperty(key);
    }
  });

  it("each value is a string", () => {
    for (const value of Object.values(reporter.styles)) {
      expect(typeof value).toBe("string");
    }
  });
});

describe("info", () => {
  it("calls console.log with a string containing the message", () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});
    reporter.info("test message");
    expect(spy).toHaveBeenCalledOnce();
    expect(spy.mock.calls[0][0]).toContain("test message");
  });
});

describe("success", () => {
  it("calls console.log with a string containing the message", () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});
    reporter.success("done");
    expect(spy).toHaveBeenCalledOnce();
    expect(spy.mock.calls[0][0]).toContain("done");
  });
});

describe("warn", () => {
  it("calls console.error with a string containing the message", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    reporter.warn("be careful");
    expect(spy).toHaveBeenCalledOnce();
    expect(spy.mock.calls[0][0]).toContain("be careful");
  });
});

describe("reportError", () => {
  it("calls console.error with a string containing the message", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    reporter.reportError("something broke");
    expect(spy).toHaveBeenCalledOnce();
    expect(spy.mock.calls[0][0]).toContain("something broke");
  });
});

describe("ProcessExecutor.commandExists", () => {
  it("returns true for node", () => {
    expect(executor.commandExists("node")).toBe(true);
  });

  it("returns false for a nonexistent command", () => {
    expect(executor.commandExists("nonexistent_command_xyz_123")).toBe(false);
  });
});

describe("ProcessExecutor.run", () => {
  it("can run echo with captureOutput and get stdout containing the text", async () => {
    const result = await executor.run("echo", ["hello"], {
      captureOutput: true,
    });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("hello");
  });

  it("throws CommandExecutionError with mustSucceed and a failing command", async () => {
    await expect(
      executor.run("false", [], { captureOutput: true, mustSucceed: true }),
    ).rejects.toThrow(CommandExecutionError);
  });

  it("throws with custom errorMessage when mustSucceed is true", async () => {
    await expect(
      executor.run("false", [], {
        captureOutput: true,
        mustSucceed: true,
        errorMessage: "custom failure",
      }),
    ).rejects.toThrow("custom failure");
  });
});

describe("isWslEnvironment", () => {
  it("returns a boolean", () => {
    expect(typeof isWslEnvironment()).toBe("boolean");
  });
});

describe("DockerDriver.ensureRunning", () => {
  it("is a method", () => {
    const docker = new DockerDriver(executor);
    expect(typeof docker.ensureRunning).toBe("function");
  });
});
