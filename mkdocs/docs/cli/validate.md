# validate

Validate a generated MCP server file.

## Usage

```bash
github-to-mcp validate [file]
github-to-mcp validate --url <url>
```

## Options

| Option        | Description                           |
| ------------- | ------------------------------------- |
| `--url <url>` | Fetch the server file from this URL and validate it instead of a local file |

## Example

```bash
github-to-mcp validate ./mcp-tools/index.ts
```
