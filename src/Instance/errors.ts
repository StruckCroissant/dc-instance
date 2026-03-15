import { DcError } from "../errors.js";

export class InstanceSetupError extends DcError {
  constructor(message: string) {
    super("instance-setup", message);
  }
}

export class InstanceDiscoveryError extends DcError {
  constructor(message: string) {
    super("instance-discovery", message);
  }
}

export class InstanceOpenError extends DcError {
  constructor(message: string) {
    super("instance-open", message);
  }
}
