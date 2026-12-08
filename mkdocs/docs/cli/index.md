# CLI Reference

Command-line interface for GitHub to MCP. The binary is `github-to-mcp`, from the `@nirholas/github-to-mcp` package (`packages/core`).

## Installation

Build it from a clone of the repository (see [Installation](../getting-started/installation.md)):

```bash
pnpm install
pnpm --filter @github-to-mcp/openapi-parser --filter @nirholas/github-to-mcp build
node packages/core/dist/cli.mjs --help
```

Examples on these pages write `github-to-mcp` for `node packages/core/dist/cli.mjs`.

## Commands

| Command                                  | Description                                                                    |
| ---------------------------------------- | ------------------------------------------------------------------------------ |
| [`github-to-mcp <urls...>`](generate.md) | Convert one or more GitHub repositories into MCP servers (the default command) |
| [`validate <file>`](validate.md)         | Validate a generated MCP server file                                           |
| [`install <url>`](install.md)            | Convert a repository and install it into Claude Desktop, Cursor or VS Code     |

## Global Options

| Option          | Description         |
| --------------- | ------------------- |
| `-V, --version` | Show version number |
| `-h, --help`    | Show help           |
| `-v, --verbose` | Debug logging       |
| `-q, --quiet`   | Minimal output      |

## Quick Examples

```bash
# Generate an MCP server into ./mcp-tools
github-to-mcp https://github.com/octocat/Hello-World

# Choose the directory
github-to-mcp https://github.com/octocat/Hello-World --dir ./hello-mcp

# Validate the generated server file
github-to-mcp validate ./hello-mcp/index.ts
```

## Environment Variables

| Variable       | Description                                                                                                                    |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `GITHUB_TOKEN` | GitHub token. Raises the API limit from 60 to 5000 requests per hour and unlocks private repositories. `--token` overrides it. |
