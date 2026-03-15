import { DcCli } from "./Command/DcCli.js";
import { WORKSPACE_ROOT } from "./Process/SystemContext.js";
import { isDcError } from "./errors.js";
import { InstanceLauncher } from "./Instance/InstanceLauncher.js";
import { InstanceManager } from "./Instance/InstanceManager.js";
import { InstanceWriterBuilder } from "./Instance/InstanceWriter.js";
import { InstanceReader } from "./Instance/InstanceReader.js";
import { DevcontainerDriver } from "./Process/Driver/DevcontainerDriver.js";
import { DockerDriver } from "./Process/Driver/DockerDriver.js";
import { ProcessExecutor } from "./Process/ProcessExecutor.js";
import { Reporter } from "./Reporter.js";

const reporter = new Reporter();

try {
  const executor = new ProcessExecutor(WORKSPACE_ROOT, reporter);
  const docker = new DockerDriver(executor);
  const devcontainer = new DevcontainerDriver(executor);
  const reader = new InstanceReader();
  const manager = new InstanceManager({
    writer: new InstanceWriterBuilder()
      .withReader(reader)
      .withExecutor(executor)
      .withDocker(docker)
      .build(),
    launcher: new InstanceLauncher({ executor, docker, devcontainer }),
    reader,
    reporter,
  });
  await new DcCli(manager).run(process.argv.slice(2));
} catch (error) {
  if (isDcError(error)) {
    reporter.reportError(error.message);
  } else if (error instanceof Error) {
    const message = error.stack ?? error.message;
    reporter.error(message);
  } else {
    reporter.error(String(error));
  }

  process.exit(1);
}
