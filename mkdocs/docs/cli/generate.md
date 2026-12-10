# Convert a repository

Generate an MCP server from a GitHub repository. This is the default command: pass one or more URLs.

## Usage

```bash
github-to-mcp [options] <urls...>
```

## Options

| Option                          | Description                                                                                                                     | Default               |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| `-o, --output <format>`         | Output format: `typescript`, `json`, `python` or `go`                                                                                 | `typescript`          |
| `-d, --dir <path>`              | Parent output directory. Each server is written to `<dir>/<repo-name>/`                                                         | `./mcp-tools`         |
| `-f, --file <path>`             | File containing a list of GitHub URLs                                                                                           |                       |
| `--sources <types>`             | Comma-separated sources to extract from                                                                                         | `readme,openapi,code` |
| `--token <token>`               | GitHub token (falls back to `$GITHUB_TOKEN`)                                                                                    |                       |
| `--no-cache`                    | Skip the cache                                                                                                                  |                       |
| `-i, --interactive`             | Interactive mode                                                                                                                |                       |
| `-w, --watch`                   | Watch mode for a local directory                                                                                                |                       |
| `--follow-docs`                 | Follow documentation links                                                                                                      | `false`               |
| `--depth <number>`              | Documentation scraping depth                                                                                                    | `2`                   |
| `--config <file>`               | JSON file whose keys are option names (for example `{"sources": "readme,openapi", "dir": "./servers"}`); command-line flags win |                       |
| `-v, --verbose` / `-q, --quiet` | Debug logging / minimal output                                                                                                  |                       |

Run `github-to-mcp --help` for the authoritative list.

## Examples

### Basic generation

```bash
github-to-mcp https://github.com/octocat/Hello-World
```

### Specify the output directory

```bash
github-to-mcp https://github.com/octocat/Hello-World --dir ./hello-mcp
```

### Python output

```bash
github-to-mcp https://github.com/octocat/Hello-World -o python
```

### Only some extraction sources

```bash
github-to-mcp https://github.com/owner/repo --sources openapi,readme
```

### Many repositories

```bash
github-to-mcp --file repos.txt --dir ./servers
```

## Running the generated server

Each repository gets its own directory, `<dir>/<repo-name>/`, holding a standalone package (`index.ts`, `package.json`, `README.md`). `-o python` writes `server.py` and `requirements.txt`; `-o go` writes `main.go` and `go.mod`; `-o json` writes `tools.json`.

```bash
cd mcp-tools/Hello-World
npm install
npm start
```

It needs Node.js 22.18 or newer, and reads `GITHUB_TOKEN` for its GitHub API calls.

## Rate limits

Without a token GitHub allows 60 API requests per hour. When the limit is hit the CLI stops with `GitHub API rate limit exceeded`, the time the limit resets, and the fix: set `GITHUB_TOKEN`.
