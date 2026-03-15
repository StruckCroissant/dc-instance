import { describe, it, expect } from "vitest";
import {
  buildInitializeCommand,
  parseInstanceMeta,
  DevcontainerConfigService,
  DevcontainerConfigServiceBuilder,
} from "../src/Config/DevcontainerConfig.js";
import { DevcontainerConfigError } from "../src/Config/errors.js";

describe("buildInitializeCommand", () => {
  it("returns truncate command for empty env map", () => {
    expect(buildInitializeCommand({})).toBe(": > ${localWorkspaceFolder}/.env");
  });

  it("generates printf command for a single env pair", () => {
    const result = buildInitializeCommand({ FOO: "bar" });
    expect(result).toContain("printf");
    expect(result).toContain("FOO=bar");
    expect(result).toContain("> ${localWorkspaceFolder}/.env");
  });

  it("joins multiple env pairs with \\n", () => {
    const result = buildInitializeCommand({ A: "1", B: "2" });
    expect(result).toContain("A=1");
    expect(result).toContain("B=2");
    expect(result).toMatch(/A=1\nB=2/);
  });

  it("escapes single quotes in values", () => {
    const result = buildInitializeCommand({ KEY: "it's" });
    // The value should not contain an unescaped single quote inside the outer quotes
    expect(result).toContain("KEY=it");
    expect(result).toContain("printf");
    // Ensure the shell quoting wraps properly (quote-break-quote pattern)
    expect(result).toMatch(/"'"'/);
  });
});

let service: DevcontainerConfigService;

function createService(): DevcontainerConfigService {
  return new DevcontainerConfigServiceBuilder().build();
}

describe("mergeOverrides", () => {
  service = createService();

  it("returns empty object for null meta and no pairs", () => {
    expect(service.mergeOverrides(null, [])).toEqual({});
  });

  it("returns parsed pairs when existingMeta is null", () => {
    expect(service.mergeOverrides(null, ["FOO=bar", "BAZ=qux"])).toEqual({
      FOO: "bar",
      BAZ: "qux",
    });
  });

  it("merges existingMeta env with new pairs", () => {
    const result = service.mergeOverrides({ env: { A: "1" } }, ["B=2"]);
    expect(result).toEqual({ A: "1", B: "2" });
  });

  it("promotes existingMeta port to PORT key", () => {
    const result = service.mergeOverrides({ port: "3000" }, []);
    expect(result).toEqual({ PORT: "3000" });
  });

  it("new pairs override existing keys", () => {
    const result = service.mergeOverrides({ env: { A: "old" } }, ["A=new"]);
    expect(result.A).toBe("new");
  });

  it("throws DevcontainerConfigError for pair without =", () => {
    expect(() => service.mergeOverrides(null, ["INVALID"])).toThrow(
      DevcontainerConfigError,
    );
  });

  it("throws DevcontainerConfigError for pair with = at start", () => {
    expect(() => service.mergeOverrides(null, ["=value"])).toThrow(
      DevcontainerConfigError,
    );
  });

  it("throws DevcontainerConfigError for invalid existingMeta", () => {
    // port must be string, env must be Record<string,string>
    expect(() => service.mergeOverrides({ env: 123 } as any, [])).toThrow(
      DevcontainerConfigError,
    );
  });
});

describe("parseInstanceMeta", () => {
  it("returns object with env when valid", () => {
    expect(parseInstanceMeta({ env: { A: "1" } })).toEqual({ env: { A: "1" } });
  });

  it("returns object with port when valid", () => {
    expect(parseInstanceMeta({ port: "8080" })).toEqual({ port: "8080" });
  });

  it("returns empty object for empty input", () => {
    expect(parseInstanceMeta({})).toEqual({});
  });

  it("throws DevcontainerConfigError for a number", () => {
    expect(() => parseInstanceMeta(42)).toThrow(DevcontainerConfigError);
  });

  it("throws DevcontainerConfigError for an array", () => {
    expect(() => parseInstanceMeta([1, 2])).toThrow(DevcontainerConfigError);
  });

  it("throws DevcontainerConfigError for null", () => {
    expect(() => parseInstanceMeta(null)).toThrow(DevcontainerConfigError);
  });
});

describe("buildConfig", () => {
  service = createService();

  it("spreads base config properties", () => {
    const base = { image: "node:20", features: { git: "latest" } };
    const result = service.buildConfig(base, "test", {});
    expect(result.image).toBe("node:20");
    expect(result.features).toEqual({ git: "latest" });
  });

  it("sets name to Vue Dev (<instanceName>)", () => {
    const result = service.buildConfig({}, "my-app", {});
    expect(result.name).toBe("Vue Dev (my-app)");
  });

  it("sets initializeCommand from env", () => {
    const result = service.buildConfig({}, "x", { PORT: "3000" });
    expect(result.initializeCommand).toBe(
      buildInitializeCommand({ PORT: "3000" }),
    );
  });

  it("overrides name and initializeCommand if base config had them", () => {
    const base = { name: "Original", initializeCommand: "echo old" };
    const result = service.buildConfig(base, "new", { A: "1" });
    expect(result.name).toBe("Vue Dev (new)");
    expect(result.initializeCommand).toBe(buildInitializeCommand({ A: "1" }));
  });
});
