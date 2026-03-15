import { describe, it, expect } from "vitest";
import { DcError, isDcError } from "../src/errors.js";
import {
  InstanceSetupError,
  InstanceDiscoveryError,
  InstanceOpenError,
} from "../src/Instance/errors.js";
import { DevcontainerConfigError } from "../src/Config/errors.js";
import {
  DependencyError,
  CommandExecutionError,
} from "../src/Process/errors.js";

describe("DcError", () => {
  it("sets domain, message, and name", () => {
    const err = new DcError("test-domain", "test message");
    expect(err.domain).toBe("test-domain");
    expect(err.message).toBe("test message");
    expect(err.name).toBe("DcError");
  });

  it("is instanceof Error", () => {
    expect(new DcError("d", "m")).toBeInstanceOf(Error);
  });
});

const subclasses = [
  {
    Cls: InstanceSetupError,
    domain: "instance-setup",
    name: "InstanceSetupError",
  },
  {
    Cls: InstanceDiscoveryError,
    domain: "instance-discovery",
    name: "InstanceDiscoveryError",
  },
  {
    Cls: InstanceOpenError,
    domain: "instance-open",
    name: "InstanceOpenError",
  },
  {
    Cls: DevcontainerConfigError,
    domain: "devcontainer-config",
    name: "DevcontainerConfigError",
  },
  { Cls: DependencyError, domain: "dependency", name: "DependencyError" },
  {
    Cls: CommandExecutionError,
    domain: "command-execution",
    name: "CommandExecutionError",
  },
] as const;

describe.each(subclasses)("$name", ({ Cls, domain, name }) => {
  it("sets the correct domain and message", () => {
    const err = new Cls("something went wrong");
    expect(err.domain).toBe(domain);
    expect(err.message).toBe("something went wrong");
  });

  it("has the correct name property", () => {
    expect(new Cls("msg").name).toBe(name);
  });

  it("is instanceof DcError and Error", () => {
    const err = new Cls("msg");
    expect(err).toBeInstanceOf(DcError);
    expect(err).toBeInstanceOf(Error);
  });
});

describe("isDcError", () => {
  it("returns true for DcError", () => {
    expect(isDcError(new DcError("d", "m"))).toBe(true);
  });

  it("returns true for all subclasses", () => {
    for (const { Cls } of subclasses) {
      expect(isDcError(new Cls("msg"))).toBe(true);
    }
  });

  it("returns false for plain Error", () => {
    expect(isDcError(new Error("plain"))).toBe(false);
  });

  it("returns false for non-errors", () => {
    expect(isDcError("string")).toBe(false);
    expect(isDcError(42)).toBe(false);
    expect(isDcError({})).toBe(false);
  });

  it("returns false for null and undefined", () => {
    expect(isDcError(null)).toBe(false);
    expect(isDcError(undefined)).toBe(false);
  });
});
