# install

Convert a repository and install the generated server straight into an MCP client.

## Usage

```bash
github-to-mcp install [options] <url>
```

## Options

| Option             | Description                                         | Default          |
| ------------------ | --------------------------------------------------- | ---------------- |
| `--claude`         | Install to Claude Desktop                           |                  |
| `--cursor`         | Install to Cursor                                   |                  |
| `--vscode`         | Install to VS Code (Cline/Roo)                      |                  |
| `--all`            | Install to all supported platforms                  |                  |
| `-d, --dir <path>` | Installation directory                              | `~/.mcp-servers` |
| `--dry-run`        | Show what would be installed without making changes |                  |

## Example

Preview first, then install:

```bash
github-to-mcp install https://github.com/octocat/Hello-World --claude --dry-run
github-to-mcp install https://github.com/octocat/Hello-World --claude
```
