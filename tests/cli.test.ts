import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockAdd, mockRecreate, mockRemove, mockOpen, mockList, mockConfig } =
  vi.hoisted(() => ({
    mockAdd: vi.fn(),
    mockRecreate: vi.fn(),
    mockRemove: vi.fn(),
    mockOpen: vi.fn(),
    mockList: vi.fn(),
    mockConfig: vi.fn(),
  }));

vi.mock("../src/Instance/InstanceManager.js", () => ({
  InstanceManager: class {
    add = mockAdd;
    recreate = mockRecreate;
    remove = mockRemove;
    open = mockOpen;
    list = mockList;
    config = mockConfig;
  },
}));

vi.mock("../src/Reporter.js", () => ({
  Reporter: class {
    styles = {
      BOLD: "",
      CYAN: "",
      GREEN: "",
      DIM: "",
      RED: "",
      RESET: "",
      YELLOW: "",
    };

    log = vi.fn();
  },
}));

import { DcCli } from "../src/Command/DcCli.js";
import { InstanceManager } from "../src/Instance/InstanceManager.js";

describe("cli", () => {
  const cli = new DcCli(new InstanceManager({} as any));
  let exitSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    exitSpy = vi.spyOn(process, "exit").mockImplementation(() => {
      throw new Error("process.exit");
    });
  });

  it("runCli with empty args calls process.exit", async () => {
    await expect(cli.run([])).rejects.toThrow("process.exit");
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it('runCli with ["add", "mytest"] calls manager.add', async () => {
    await cli.run(["add", "mytest"]);
    expect(mockAdd).toHaveBeenCalledWith({
      name: "mytest",
      envPairs: [],
      force: false,
      branch: undefined,
    });
  });

  it("runCli with add --env PORT=3000 passes envPairs", async () => {
    await cli.run(["add", "mytest", "--env", "PORT=3000"]);
    expect(mockAdd).toHaveBeenCalledWith(
      expect.objectContaining({ envPairs: ["PORT=3000"] }),
    );
  });

  it("runCli with add --env PORT=3000 --env DB=local passes both envPairs", async () => {
    await cli.run(["add", "mytest", "--env", "PORT=3000", "--env", "DB=local"]);
    expect(mockAdd).toHaveBeenCalledWith(
      expect.objectContaining({ envPairs: ["PORT=3000", "DB=local"] }),
    );
  });

  it('runCli with alias "a" calls manager.add', async () => {
    await cli.run(["a", "mytest"]);
    expect(mockAdd).toHaveBeenCalledWith(
      expect.objectContaining({ name: "mytest" }),
    );
  });

  it('runCli with ["remove", "mytest"] calls manager.remove', async () => {
    await cli.run(["remove", "mytest"]);
    expect(mockRemove).toHaveBeenCalledWith("mytest");
  });

  it('runCli with alias "rm" calls manager.remove', async () => {
    await cli.run(["rm", "mytest"]);
    expect(mockRemove).toHaveBeenCalledWith("mytest");
  });

  it('runCli with ["open", "mytest"] calls manager.open', async () => {
    await cli.run(["open", "mytest"]);
    expect(mockOpen).toHaveBeenCalledWith("mytest");
  });

  it('runCli with ["list"] calls manager.list', async () => {
    await cli.run(["list"]);
    expect(mockList).toHaveBeenCalled();
  });

  it('runCli with alias "ls" calls manager.list', async () => {
    await cli.run(["ls"]);
    expect(mockList).toHaveBeenCalled();
  });

  it('runCli with ["recreate", "mytest"] calls manager.recreate', async () => {
    await cli.run(["recreate", "mytest"]);
    expect(mockRecreate).toHaveBeenCalledWith(
      expect.objectContaining({ name: "mytest", envPairs: [] }),
    );
  });

  it('runCli with ["config", "mytest"] calls manager.config', async () => {
    await cli.run(["config", "mytest"]);
    expect(mockConfig).toHaveBeenCalledWith({ name: "mytest", envPairs: [] });
  });

  it("runCli with config --env PORT=3000 passes envPairs", async () => {
    await cli.run(["config", "mytest", "--env", "PORT=3000"]);
    expect(mockConfig).toHaveBeenCalledWith({
      name: "mytest",
      envPairs: ["PORT=3000"],
    });
  });
});
