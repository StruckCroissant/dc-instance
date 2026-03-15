import { DcError } from "../errors.js";

export class DevcontainerConfigError extends DcError {
  constructor(message: string) {
    super("devcontainer-config", message);
  }
}
