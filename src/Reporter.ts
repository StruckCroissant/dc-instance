import { colorize } from "json-colorizer";

const useColor = process.stdout.isTTY;
const RED = useColor ? "\x1b[0;31m" : "";
const YELLOW = useColor ? "\x1b[0;33m" : "";
const GREEN = useColor ? "\x1b[0;32m" : "";
const CYAN = useColor ? "\x1b[0;36m" : "";
const BOLD = useColor ? "\x1b[1m" : "";
const DIM = useColor ? "\x1b[2m" : "";
const RESET = useColor ? "\x1b[0m" : "";

export class Reporter {
  public readonly styles = {
    BOLD,
    CYAN,
    GREEN,
    DIM,
    RED,
    RESET,
    YELLOW,
  };

  public log(message: string): void {
    console.log(message);
  }

  public error(message: string): void {
    console.error(message);
  }

  public info(message: string): void {
    this.log(`${CYAN}${BOLD}→${RESET} ${message}`);
  }

  public success(message: string): void {
    this.log(`${GREEN}${BOLD}✔${RESET} ${message}`);
  }

  public warn(message: string): void {
    this.error(`${YELLOW}${BOLD}⚠${RESET}  ${message}`);
  }

  public reportError(message: string): void {
    this.error(`${RED}${BOLD}✘ Error:${RESET} ${message}`);
  }

  public json(value: unknown): void {
    const str = JSON.stringify(value, null, 2);
    this.log(useColor ? colorize(str) : str);
  }

  public pipe(line: string): void {
    const message = useColor ? `\x1b[90m|  ${line}\x1b[0m` : `|  ${line}`;
    this.log(message);
  }

  public pipeError(line: string): void {
    const message = useColor ? `\x1b[90m|  ${line}\x1b[0m` : `|  ${line}`;
    this.error(message);
  }
}
