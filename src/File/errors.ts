import { DcError } from "../errors.js";

export class FileWriteError extends DcError {
  constructor(message: string) {
    super("file-write", message);
  }
}
