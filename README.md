# dc — Dev Container Instance Manager

A CLI tool for managing multiple Dev Container instances from a single project. Create isolated development environments with custom configurations, environment variables, and git branch support — then open them directly in VS Code.

## Prerequisites

- **Node.js** 20+
- **Docker** (running)
- **[Dev Container CLI](https://github.com/devcontainers/cli)** (`devcontainer`)
- **VS Code** with the Dev Containers extension (for `dc open`)

## Installation

```bash
git clone <repo-url> && cd dc-instance
npm install
npm run build
```

The `bin/dc` wrapper auto-builds on first run, so you can also just run it directly:

```bash
./bin/dc <command>
```

## Usage

### Add an instance

```bash
dc add <name> [--env K=V]... [--branch <branch>] [--force]
```

Creates a new Dev Container instance. Each instance gets its own `devcontainer.json` and metadata stored under `.devcontainer/instances/<name>/`.

```bash
dc add feature-login --env PORT=3000 --env API_URL=http://localhost:8080 --branch feature/login
```

- `--env` — Environment variable override in `K=V` format (repeatable)
- `--branch` — Git branch to checkout or create
- `--force` — Overwrite if the instance already exists

### Open an instance

```bash
dc open <name>
```

Starts the container (if not already running) and opens it in VS Code via the Dev Containers extension. On WSL, it launches `code` through `cmd.exe`.

### List instances

```bash
dc list
```

Lists all discovered instances and their environment configurations.

### Recreate an instance

```bash
dc recreate <name> [--env K=V]... [--branch <branch>]
```

Rebuilds an instance while preserving existing environment overrides. New `--env` values are merged on top.

### Remove an instance

```bash
dc remove <name>
```

Deletes the instance directory and removes associated Docker containers.

### Show computed config

```bash
dc config <name> [--env K=V]...
```

Outputs the final `devcontainer.json` that would be generated, without writing anything. Useful for debugging.

### Command aliases

| Command    | Alias |
| ---------- | ----- |
| `add`      | `a`   |
| `recreate` | `rc`  |
| `remove`   | `rm`  |
| `list`     | `ls`  |

## How It Works

Each instance is stored under `.devcontainer/instances/<name>/` with two files:

- **`devcontainer.json`** — Full Dev Container configuration, built by merging a base template (`.devcontainer/base.devcontainer.json`) with instance-specific overrides.
- **`instance.json`** — Instance metadata (port, environment variables).

Environment variables are injected via an `initializeCommand` that writes a `.env` file into the workspace before the container starts.

The generated config is validated against the [official Dev Container JSON schema](https://github.com/devcontainers/spec), which is fetched and cached locally.

## Project Structure

```
src/
├── index.ts                    # Entry point
├── Reporter.ts                 # Terminal output with ANSI colors
├── errors.ts                   # Base error class (DcError)
├── Command/
│   └── DcCli.ts                # CLI definition (commander)
├── Config/
│   ├── DevcontainerConfig.ts   # Config merging, building, validation
│   └── Driver/
│       └── AjvSchemaValidator.ts  # JSON schema validation with caching
├── File/
│   └── FileManager.ts          # File system operations
├── Instance/
│   ├── InstanceManager.ts      # Orchestrates all instance operations
│   ├── InstanceLauncher.ts     # Container startup & VS Code opening
│   ├── InstanceReader.ts       # Instance discovery & metadata parsing
│   └── InstanceWriter.ts       # Instance creation & persistence
└── Process/
    ├── ProcessExecutor.ts      # Async command runner
    ├── SystemContext.ts         # Environment detection (WSL, paths)
    └── Driver/
        ├── DevcontainerDriver.ts  # devcontainer CLI wrapper
        └── DockerDriver.ts        # docker CLI wrapper
```

## Development

```bash
# Build
npm run build

# Build in watch mode
npm run build:watch

# Run tests
npm test

# Run tests in watch mode
npm run test:watch

# Format code
npm run format
```

## Examples

The `examples/` directory contains sample projects demonstrating different Dev Container setups:

- **`compose/`** — Vue app with Docker Compose (dev + production services)
- **`dockerfile/`** — Simple Node.js app with a Dockerfile
- **`image/`** — Bare image-based Dev Container configuration
