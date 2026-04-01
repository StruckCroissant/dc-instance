import { describe, it, expect, vi, beforeEach } from "vitest";

import { InstanceLauncher } from "../src/Instance/InstanceLauncher.js";
import { InstanceOpenError } from "../src/Instance/errors.js";
import { DependencyError } from "../src/Process/errors.js";

const mocks = vi.hoisted(() => ({
  commandExists: vi.fn() as ReturnType<typeof vi.fn>,
  executorRun: vi.fn() as ReturnType<typeof vi.fn>,
  dockerEnsureRunning: vi.fn() as ReturnType<typeof vi.fn>,
  dockerPs: vi.fn() as ReturnType<typeof vi.fn>,
  dockerInspect: vi.fn() as ReturnType<typeof vi.fn>,
  dockerRm: vi.fn() as ReturnType<typeof vi.fn>,
  devcontainerUp: vi.fn() as ReturnType<typeof vi.fn>,
  devcontainerIsAvailable: vi.fn() as ReturnType<typeof vi.fn>,
  info: vi.fn() as ReturnType<typeof vi.fn>,
  success: vi.fn() as ReturnType<typeof vi.fn>,
  warn: vi.fn() as ReturnType<typeof vi.fn>,
  requireInstance: vi.fn() as ReturnType<typeof vi.fn>,
  log: vi.fn() as ReturnType<typeof vi.fn>,
}));

const reporter = {
  styles: {
    BOLD: "",
    CYAN: "",
    GREEN: "",
    DIM: "",
    RED: "",
    RESET: "",
    YELLOW: "",
  },
  info: mocks.info,
  success: mocks.success,
  warn: mocks.warn,
  log: mocks.log,
};

const instanceReader = {
  requireInstance: mocks.requireInstance,
};

const mockExecutor = {
  commandExists: mocks.commandExists,
  run: mocks.executorRun,
};

const mockDocker = {
  ensureRunning: mocks.dockerEnsureRunning,
  ps: mocks.dockerPs,
  inspect: mocks.dockerInspect,
  rm: mocks.dockerRm,
};

const mockDevcontainer = {
  isAvailable: mocks.devcontainerIsAvailable,
  up: mocks.devcontainerUp,
};

let launcher: InstanceLauncher;
let isWsl: boolean;

beforeEach(() => {
  vi.restoreAllMocks();
  mocks.commandExists.mockReturnValue(false);
  mocks.executorRun.mockResolvedValue({ status: 0, stdout: "", stderr: "" });
  mocks.dockerEnsureRunning.mockResolvedValue(undefined);
  mocks.dockerPs.mockResolvedValue([]);
  mocks.dockerInspect.mockResolvedValue("");
  mocks.dockerRm.mockResolvedValue(undefined);
  mocks.devcontainerIsAvailable.mockReturnValue(true);
  mocks.devcontainerUp.mockResolvedValue({ status: 0, stdout: "", stderr: "" });
  isWsl = false;

  launcher = new InstanceLauncher({
    instancesDir: "/tmp/test-instances",
    workspaceRoot: "/tmp/test-workspace",
    executor: mockExecutor as any,
    docker: mockDocker as any,
    devcontainer: mockDevcontainer as any,
    isWsl,
    instanceReader: instanceReader as any,
    reporter: reporter as any,
  });
});

const SUCCESSFUL_UP_OUTPUT =
  '{"containerId":"abc123","remoteWorkspaceFolder":"/app"}';

function mockUpSuccess() {
  mocks.devcontainerUp.mockResolvedValue({
    status: 0,
    stdout: SUCCESSFUL_UP_OUTPUT,
    stderr: "",
  });
  mocks.commandExists.mockImplementation((cmd: string) => cmd === "code");
}

describe("InstanceLauncher", () => {
  it("throws InstanceOpenError when name is empty string", async () => {
    await expect(launcher.launch("")).rejects.toThrow(InstanceOpenError);
    await expect(launcher.launch("")).rejects.toThrow("name is required");
  });

  it("calls requireInstance with the name", async () => {
    mockUpSuccess();
    await launcher.launch("myapp");
    expect(mocks.requireInstance).toHaveBeenCalledWith("myapp");
  });

  it("throws when devcontainer CLI is not available", async () => {
    mocks.devcontainerIsAvailable.mockReturnValue(false);
    mocks.devcontainerUp.mockRejectedValue(
      new DependencyError("Could not find 'devcontainer' CLI"),
    );
    await expect(launcher.launch("test")).rejects.toThrow(DependencyError);
    await expect(launcher.launch("test")).rejects.toThrow(/devcontainer/i);
  });

  it("calls devcontainer.up with config and workspace", async () => {
    mockUpSuccess();
    await launcher.launch("test");
    expect(mocks.devcontainerUp).toHaveBeenCalledWith(
      "/tmp/test-instances/test/devcontainer.json",
      "/tmp/test-workspace",
    );
  });

  it("throws InstanceOpenError when devcontainer up fails with generic error", async () => {
    mocks.devcontainerUp.mockResolvedValue({
      status: 1,
      stdout: "",
      stderr: "something broke",
    });
    await expect(launcher.launch("test")).rejects.toThrow(InstanceOpenError);
    await expect(launcher.launch("test")).rejects.toThrow(
      /failed to start instance/,
    );
  });

  it("throws with missing env var message when up fails and output contains missing variable", async () => {
    mocks.devcontainerUp.mockResolvedValue({
      status: 1,
      stdout: "",
      stderr: "required variable HOST_PORT is missing a value",
    });
    await expect(launcher.launch("test")).rejects.toThrow(InstanceOpenError);
    await expect(launcher.launch("test")).rejects.toThrow(/HOST_PORT/);
    await expect(launcher.launch("test")).rejects.toThrow(
      /environment variables are missing/,
    );
  });

  it("throws when containerId cannot be parsed from output", async () => {
    mocks.devcontainerUp.mockResolvedValue({
      status: 0,
      stdout: "no json here",
      stderr: "",
    });
    await expect(launcher.launch("test")).rejects.toThrow(InstanceOpenError);
    await expect(launcher.launch("test")).rejects.toThrow(/containerId/);
  });

  it("successfully parses containerId and opens VS Code via code command", async () => {
    mockUpSuccess();

    await launcher.launch("test");

    const expectedHex = Buffer.from("abc123", "utf8").toString("hex");
    const expectedUri = `vscode-remote://attached-container+${expectedHex}/app`;

    expect(mocks.executorRun).toHaveBeenCalledWith("code", [
      "--new-window",
      "--folder-uri",
      expectedUri,
    ]);
  });

  it("opens via cmd.exe when isWsl is true and cmd.exe exists", async () => {
    launcher = new InstanceLauncher({
      instancesDir: "/tmp/test-instances",
      workspaceRoot: "/tmp/test-workspace",
      executor: mockExecutor as any,
      docker: mockDocker as any,
      devcontainer: mockDevcontainer as any,
      isWsl: true,
      instanceReader: instanceReader as any,
      reporter: reporter as any,
    });
    mocks.commandExists.mockImplementation((cmd: string) => cmd === "cmd.exe");
    mockUpSuccess();
    // Re-apply cmd.exe mock after mockUpSuccess overrides
    mocks.commandExists.mockImplementation((cmd: string) => cmd === "cmd.exe");

    await launcher.launch("test");

    const expectedHex = Buffer.from("abc123", "utf8").toString("hex");
    const expectedUri = `vscode-remote://attached-container+${expectedHex}/app`;

    expect(mocks.executorRun).toHaveBeenCalledWith("cmd.exe", [
      "/c",
      "code",
      "--new-window",
      "--folder-uri",
      expectedUri,
    ]);
  });
});
