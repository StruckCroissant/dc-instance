import fs from "node:fs";
import path from "node:path";

import { FileWriteError } from "./errors.js";

export class FileManager {
  join(...paths: string[]): string {
    return path.join(...paths);
  }

  resolve(...paths: string[]): string {
    return path.resolve(...paths);
  }

  dirname(filePath: string): string {
    return path.dirname(filePath);
  }

  exists(filePath: string): boolean {
    return fs.existsSync(filePath);
  }

  isDirectory(filePath: string): boolean {
    try {
      return fs.statSync(filePath).isDirectory();
    } catch {
      return false;
    }
  }

  readTextFile(filePath: string): string {
    return fs.readFileSync(filePath, "utf8");
  }

  listDirectories(dirPath: string): string[] {
    return fs
      .readdirSync(dirPath, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
  }

  ensureDirectoryExists(dirPath: string): void {
    try {
      fs.mkdirSync(dirPath, { recursive: true });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new FileWriteError(
        `failed to create directory '${dirPath}': ${reason}`,
      );
    }
  }

  writeJsonFile(filePath: string, data: unknown): void {
    try {
      fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new FileWriteError(
        `failed to write JSON file '${filePath}': ${reason}`,
      );
    }
  }

  removeDirectory(dirPath: string): void {
    try {
      fs.rmSync(dirPath, { recursive: true, force: true });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new FileWriteError(
        `failed to remove directory '${dirPath}': ${reason}`,
      );
    }
  }
}
