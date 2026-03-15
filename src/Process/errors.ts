import { DcError } from "../errors.js";

export class DependencyError extends DcError {
  constructor(message: string) {
    super("dependency", message);
  }
}

export class CommandExecutionError extends DcError {
  constructor(message: string) {
    super("command-execution", message);
  }
}
