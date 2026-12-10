# GitHub to MCP VS Code Extension

Convert GitHub repositories to MCP (Model Context Protocol) servers directly from VS Code. The extension runs the same generator as the [github-to-mcp CLI](../../README.md): it reads a repository's OpenAPI specs, README, source code and GraphQL schemas, lists the tools it found, and writes an MCP server you can run.

![GitHub to MCP](https://img.shields.io/badge/VS%20Code-Extension-blue) ![License](https://img.shields.io/badge/license-all%20rights%20reserved-lightgrey)

## Features

### Multiple Conversion Methods

#### Convert from URL

Enter any GitHub repository URL to convert:

- Press `Ctrl+Shift+M` (or `Cmd+Shift+M` on Mac)
- Or use Command Palette: "GitHub to MCP: Convert from URL"

#### Convert Current Workspace

Convert the currently open GitHub repository:

- Press `Ctrl+Shift+Alt+M` (or `Cmd+Shift+Alt+M` on Mac)
- Or use Command Palette: "GitHub to MCP: Convert Current Workspace"

#### Convert from Clipboard

Quickly convert a GitHub URL from your clipboard:

- Run "GitHub to MCP: Convert from Clipboard"

### Example Repositories

Pick a well-known repository from a short built-in list and convert it. This is a fixed list shipped with the extension, not a registry of MCP servers:

- Run "GitHub to MCP: Browse Example Repositories"
- Filter by category or search by name

### Activity Bar Views

#### MCP Servers View

See all your converted MCP servers at a glance:

- Expandable tree showing servers and their tools
- Click to view details
- Right-click for quick actions

#### Tools Explorer

Explore all extracted tools across servers:

- Grouped by category
- Filter/search capability
- View tool parameters and descriptions (the parameters under each tool can be turned off with `showToolParameters`)

#### Conversion History

Track your conversion history:

- See recent conversions
- Quick access to results
- Remove or clear history

### Webview Panels

#### Results Panel

Webview showing conversion results:

- Overview with statistics
- List of extracted tools with details
- The generated TypeScript server (`index.ts`)
- Configuration snippets for Claude Desktop and Cursor

#### Tool Details Panel

Inspect individual tools:

- Full description and parameters
- Copy the tool definition or a parameters JSON you fill in
- It does not call the tool: the extension has no running server to call

### Claude Desktop Integration

#### Auto-Configure Claude Desktop

Write converted servers to disk and add them to your Claude Desktop config:

- Run "GitHub to MCP: Configure Claude Desktop"
- Select servers to add
- Choose the output directory (or set `defaultOutputDirectory`)
- The server files are written and `claude_desktop_config.json` is updated. An existing config that is not valid JSON is left unchanged.
- Run `npm install` (TypeScript) or `pip install -r requirements.txt` (Python) in each server folder, then restart Claude Desktop

#### Open Claude Config

Quickly access your Claude Desktop configuration file:

- Run "GitHub to MCP: Open Claude Desktop Config"

### Status Bar

- Shows when you're in a GitHub repository
- Click for quick actions menu
- Shows conversion state: working, done, or failed

### Auto-Detection

When you open a GitHub repository folder:

- The extension detects it automatically
- Offers to convert it to an MCP server
- Can be disabled in settings

## Commands

| Command                     | Keybinding         | Description                                                                              |
| --------------------------- | ------------------ | ---------------------------------------------------------------------------------------- |
| Convert from URL            | `Ctrl+Shift+M`     | Enter a GitHub URL to convert                                                            |
| Convert Current Workspace   | `Ctrl+Shift+Alt+M` | Convert the open repository                                                              |
| Convert from Clipboard      | -                  | Convert URL from clipboard                                                               |
| Browse Example Repositories | -                  | Pick a well-known repository to convert                                                  |
| Configure Claude Desktop    | -                  | Write server files and add them to the Claude Desktop config                             |
| Export Server Files         | -                  | Write a converted server's files to a folder (right-click a history item)                |
| Open Claude Desktop Config  | -                  | Open config file in editor                                                               |
| Copy MCP Config             | -                  | Copy config for Claude Desktop, Cursor or raw JSON                                       |
| Validate MCP Server         | -                  | Check a server file for the MCP SDK import, a server and tool handlers (does not run it) |
| Show Output                 | -                  | Show extension logs                                                                      |
| Open Conversion Panel       | `Ctrl+K Ctrl+M`    | Open the conversion webview                                                              |

## Settings

| Setting                                | Type    | Default        | Description                                                       |
| -------------------------------------- | ------- | -------------- | ----------------------------------------------------------------- |
| `github-to-mcp.defaultPlatform`        | string  | `"claude"`     | Platform listed first when copying a config                       |
| `github-to-mcp.autoDetect`             | boolean | `true`         | Auto-detect GitHub repos when opening                             |
| `github-to-mcp.historyLimit`           | number  | `20`           | Maximum items in history                                          |
| `github-to-mcp.alwaysShowStatusBar`    | boolean | `false`        | Always show status bar item                                       |
| `github-to-mcp.githubToken`            | string  | `""`           | GitHub token used when converting (falls back to `GITHUB_TOKEN`)  |
| `github-to-mcp.defaultOutputDirectory` | string  | `""`           | Folder server files are written into (empty: ask each time)       |
| `github-to-mcp.defaultRuntime`         | string  | `"typescript"` | Language of exported files and copied configs (typescript/python) |
| `github-to-mcp.showToolParameters`     | boolean | `true`         | Show parameters in Tools Explorer                                 |
| `github-to-mcp.logLevel`               | string  | `"info"`       | Logging level (debug/info/warn/error)                             |

## Installation

### From VS Code Marketplace

1. Open VS Code
2. Go to Extensions (`Ctrl+Shift+X`)
3. Search for "GitHub to MCP"
4. Click Install

### From VSIX File

1. Download the `.vsix` file from [Releases](https://github.com/nirholas/github-to-mcp/releases)
2. In VS Code, run "Extensions: Install from VSIX..."
3. Select the downloaded file

### From Source

1. Clone the repository:
   ```bash
   git clone https://github.com/nirholas/github-to-mcp.git
   cd github-to-mcp
   ```
2. Install dependencies:
   ```bash
   pnpm install
   ```
3. Build the extension:
   ```bash
   cd apps/vscode
   pnpm run build
   ```
4. Press `F5` to launch in debug mode

## Usage Guide

### Quick Start

1. **Install the extension** from the VS Code Marketplace

2. **Convert a repository:**
   - Press `Ctrl+Shift+M`
   - Enter a GitHub URL like `https://github.com/stripe/stripe-node`
   - Wait for the conversion to finish (the notification shows what the generator is doing)

3. **View results:**
   - Results panel opens automatically
   - See extracted tools and the generated code
   - Run "Export Server Files" to write the server to a folder, then copy the configuration for your AI assistant

4. **Configure Claude Desktop:**
   - Run "GitHub to MCP: Configure Claude Desktop"
   - Select servers to add
   - Run `npm install` in each server folder
   - Restart Claude Desktop

### Example Workflow

```
1. Find an interesting GitHub repo (e.g., an API client library)
2. Copy the URL: https://github.com/openai/openai-node
3. In VS Code, press Ctrl+Shift+M
4. Paste the URL and press Enter
5. View the extracted tools in the results panel
6. Run "GitHub to MCP: Configure Claude Desktop", pick the server and an output folder
7. Run npm install in the server folder
8. Restart Claude Desktop and use the new tools
```

### Working with Generated Servers

The files are the ones the `github-to-mcp` command line writes, rendered by the same generator. You can:

- **Export** them to a folder (Export Server Files)
- **Copy** the configuration snippet for Claude Desktop, Cursor or raw JSON
- **Run** them with Node.js 22.18 or newer (`npm install`, then `node index.ts`) or with Python (`pip install -r requirements.txt`, then `python server.py`)

Files written for TypeScript (`defaultRuntime`: typescript):

- `index.ts` - the server, with the tool handlers
- `package.json` - dependencies and the start script
- `README.md` - how to run it

For Python: `server.py`, `requirements.txt` and `README.md`. Go output is available from the CLI (`--output go`), not from the extension.

## API Reference

The extension uses the `@nirholas/github-to-mcp` core library which:

- Analyzes GitHub repositories
- Extracts OpenAPI/Swagger specs
- Parses README documentation
- Identifies code patterns
- Generates MCP-compatible tool definitions

## Troubleshooting

### GitHub API Rate Limiting

If you see rate limit errors, the notification offers "Set GitHub Token":

1. Go to Settings > GitHub to MCP
2. Add your GitHub Personal Access Token (or set `GITHUB_TOKEN` in the environment VS Code starts from)
3. This raises the GitHub API rate limit from 60 to 5000 requests an hour

### Claude Desktop Not Detecting Servers

1. Ensure the config file path is correct for your OS
2. Check that the server file path in config is absolute
3. Restart Claude Desktop after config changes
4. Check the MCP server logs for errors

### Extension Not Activating

1. Ensure you have VS Code 1.85.0 or higher
2. Check the Output panel for error messages
3. Try reloading the window (`Ctrl+Shift+P` > "Reload Window")

## Contributing

Contributions are welcome! See [CONTRIBUTING.md](../../CONTRIBUTING.md) for guidelines.

## Requirements

- VS Code 1.85.0 or higher
- Node.js 22.18 or higher to run exported TypeScript servers, or Python 3 with the `mcp` package for Python servers

## License

All rights reserved. See [LICENSE](../../LICENSE).

## Links

- [GitHub Repository](https://github.com/nirholas/github-to-mcp)
- [Issue Tracker](https://github.com/nirholas/github-to-mcp/issues)
- [Documentation](https://github-to-mcp-docs.modelcontextprotocol.name)
- [MCP Protocol Specification](https://modelcontextprotocol.io)
