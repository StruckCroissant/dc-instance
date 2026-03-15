export class DcError extends Error {
  public readonly domain: string;

  constructor(domain: string, message: string) {
    super(message);
    this.name = this.constructor.name;
    this.domain = domain;
  }
}

export function isDcError(value: unknown): value is DcError {
  return value instanceof DcError;
}
