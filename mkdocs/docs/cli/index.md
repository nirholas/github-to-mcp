# CLI Reference

Command-line interface for GitHub to MCP. The binary is `github-to-mcp`, from the `@nirholas/github-to-mcp` package (`packages/core`).

## Installation

Run it without installing (Node.js 22.20+ or 24.5+), or install it globally:

```bash
npx -y @nirholas/github-to-mcp --help
npm install -g @nirholas/github-to-mcp   # then: github-to-mcp --help
```

To work on the CLI itself, build it from a clone (see [Installation](../getting-started/installation.md)). Examples on these pages write `github-to-mcp` for `npx -y @nirholas/github-to-mcp`.

## Commands

| Command                                  | Description                                                                    |
| ---------------------------------------- | ------------------------------------------------------------------------------ |
| [`github-to-mcp <urls...>`](generate.md) | Convert one or more GitHub repositories into MCP servers (the default command) |
| [`validate [file]`](validate.md)           | Validate a generated MCP server file                                           |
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
