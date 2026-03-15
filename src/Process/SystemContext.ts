import { fileURLToPath } from "node:url";

import { FileManager } from "../File/FileManager.js";
import { Reporter } from "../Reporter.js";

const fileManager = new FileManager();
const reporter = new Reporter();

const __filename = fileURLToPath(import.meta.url);
const __dirname = fileManager.dirname(__filename);

export const WORKSPACE_ROOT = fileManager.resolve(__dirname, "../..");
export const INSTANCES_DIR = fileManager.join(
  WORKSPACE_ROOT,
  ".devcontainer",
  "instances",
);

export function die(message: string): never {
  reporter.reportError(message);
  process.exit(1);
}

export function isWslEnvironment(): boolean {
  if (process.env.WSL_DISTRO_NAME) {
    return true;
  }

  try {
    const content = fileManager.readTextFile("/proc/version");
    return /microsoft|wsl/i.test(content);
  } catch {
    return false;
  }
}
