import { Command } from "commander";

import { InstanceManager } from "../Instance/InstanceManager.js";
import { Reporter } from "../Reporter.js";

const reporter = new Reporter();

export class DcCli {
  #program: Command;

  constructor(private readonly manager: InstanceManager) {
    this.#program = this.createProgram();
  }

  private createProgram(): Command {
    const program = new Command();

    program
      .name("dc")
      .description("Manage devcontainer instances")
      .showHelpAfterError(true)
      .helpCommand(false)
      .configureHelp({
        styleTitle: (title: string) =>
          `${reporter.styles.BOLD}${title}${reporter.styles.RESET}`,
        styleUsage: (str: string) =>
          `${reporter.styles.CYAN}${str}${reporter.styles.RESET}`,
        styleCommandText: (str: string) =>
          `${reporter.styles.CYAN}${reporter.styles.BOLD}${str}${reporter.styles.RESET}`,
        styleOptionTerm: (str: string) =>
          `${reporter.styles.GREEN}${str}${reporter.styles.RESET}`,
        styleSubcommandTerm: (str: string) =>
          `${reporter.styles.CYAN}${str}${reporter.styles.RESET}`,
        styleArgumentTerm: (str: string) =>
          `${reporter.styles.BOLD}${str}${reporter.styles.RESET}`,
        styleDescriptionText: (str: string) =>
          `${reporter.styles.DIM}${str}${reporter.styles.RESET}`,
      })
      .configureOutput({
        outputError: (str: string, write: (message: string) => void) =>
          write(`${reporter.styles.RED}${str}${reporter.styles.RESET}`),
      });

    program
      .command("add")
      .alias("a")
      .argument("<name>")
      .option(
        "--env <pair>",
        "Environment override in K=V format (repeatable)",
        (value: string, prev: string[]) => {
          prev.push(value);
          return prev;
        },
        [],
      )
      .option("--branch <branch>", "Git branch to checkout/create")
      .option("--force", "Allow overwrite when instance exists", false)
      .action(
        async (
          name: string,
          options: { env: string[]; branch?: string; force?: boolean },
        ) => {
          await this.manager.add({
            name,
            branch: options.branch,
            force: options.force,
            envPairs: options.env,
          });
        },
      );

    program
      .command("recreate")
      .alias("rc")
      .argument("<name>")
      .option(
        "--env <pair>",
        "Environment override in K=V format (repeatable)",
        (value: string, prev: string[]) => {
          prev.push(value);
          return prev;
        },
        [],
      )
      .option("--branch <branch>", "Git branch to checkout/create")
      .action(
        async (name: string, options: { env: string[]; branch?: string }) => {
          await this.manager.recreate({
            name,
            branch: options.branch,
            envPairs: options.env,
          });
        },
      );

    program
      .command("remove")
      .alias("rm")
      .argument("<name>")
      .action(async (name: string) => {
        await this.manager.remove(name);
      });

    program
      .command("open")
      .argument("<name>")
      .action(async (name: string) => {
        await this.manager.open(name);
      });

    program
      .command("list")
      .alias("ls")
      .action(() => {
        this.manager.list();
      });

    program
      .command("config")
      .argument("<name>")
      .option(
        "--env <pair>",
        "Environment override in K=V format (repeatable)",
        (value: string, prev: string[]) => {
          prev.push(value);
          return prev;
        },
        [],
      )
      .description(
        "Show computed devcontainer config without creating anything",
      )
      .action(async (name: string, options: { env: string[] }) => {
        await this.manager.config({ name, envPairs: options.env });
      });

    return program;
  }

  usage(): void {
    reporter.log(
      `${reporter.styles.BOLD}Usage:${reporter.styles.RESET} dc <command> [options]`,
    );
    reporter.log("");
    reporter.log(`${reporter.styles.BOLD}Commands:${reporter.styles.RESET}`);
    reporter.log(
      `  ${reporter.styles.CYAN}add${reporter.styles.RESET} <name> [--env K=V]... [--branch <branch>]   Create a new instance`,
    );
    reporter.log(
      `  ${reporter.styles.CYAN}recreate${reporter.styles.RESET} <name> [--env K=V]... [--branch <branch>]  Recreate an instance`,
    );
    reporter.log(
      `  ${reporter.styles.CYAN}remove${reporter.styles.RESET} <name>                                                        Remove an instance`,
    );
    reporter.log(
      `  ${reporter.styles.CYAN}open${reporter.styles.RESET} <name>                                                          Open an instance in VS Code`,
    );
    reporter.log(
      `  ${reporter.styles.CYAN}list${reporter.styles.RESET}                                                                 List all instances`,
    );
    reporter.log(
      `  ${reporter.styles.CYAN}config${reporter.styles.RESET} <name> [--env K=V]...                              Show computed devcontainer config`,
    );
  }

  async run(args: string[]): Promise<void> {
    if (args.length === 0) {
      this.usage();
      process.exit(1);
    }

    this.#program = this.createProgram();
    await this.#program.parseAsync(args, { from: "user" });
  }
}
