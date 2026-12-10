# @nirholas/github-to-mcp-server

[![npm](https://img.shields.io/npm/v/@nirholas/github-to-mcp-server)](https://www.npmjs.com/package/@nirholas/github-to-mcp-server)

`@nirholas/github-to-mcp-server` is an MCP server that converts GitHub repositories and OpenAPI specs into MCP servers from inside Claude Desktop, Claude Code, Cursor or any MCP client. It provides 14 tools, 4 documentation resources and 8 prompts over stdio.

```bash
npx -y @nirholas/github-to-mcp-server
```

## Overview

This MCP server allows AI assistants to convert GitHub repositories into MCP servers on demand. It's the meta layer - using MCP to create MCP servers!

## Installation

```bash
# Install globally
npm install -g @nirholas/github-to-mcp-server

# Or use npx
npx -y @nirholas/github-to-mcp-server
```

Requires Node.js 22.20+ or 24.5+. Set `GITHUB_TOKEN` to raise the GitHub API limit from 60 to 5,000 requests per hour and to read private repositories; tools that take a `github_token` argument use it in place of the variable.

## Configuration

### Claude Desktop

Add to `~/Library/Application Support/Claude/claude_desktop_config.json` (macOS):

```json
{
  "mcpServers": {
    "github-to-mcp": {
      "command": "npx",
      "args": ["-y", "@nirholas/github-to-mcp-server"],
      "env": {
        "GITHUB_TOKEN": "your-github-token"
      }
    }
  }
}
```

### Cursor

Add to `.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "github-to-mcp": {
      "command": "npx",
      "args": ["-y", "@nirholas/github-to-mcp-server"]
    }
  }
}
```

## Available Tools

### `convert_repo`

Convert a GitHub repository into a complete MCP server implementation.

```
Arguments:
- github_url (required): The GitHub repository URL
- output_language: "typescript", "python" or "go" (default: typescript)
- sources: Array of extraction sources to use
- github_token: GitHub token for private repos
```

### `list_extracted_tools`

Preview what tools would be extracted from a repository without generating the full server.

```
Arguments:
- github_url (required): The GitHub repository URL
- sources: Array of extraction sources
- github_token: GitHub token (optional)
```

### `validate_mcp_server`

Validate MCP server code for correctness and best practices.

```
Arguments:
- code (required): The MCP server code to validate
- language (required): "typescript" or "python"
```

### `generate_claude_config`

Generate Claude Desktop configuration for an MCP server.

```
Arguments:
- server_name (required): Name for the server
- server_path (required): Path to the server file
- language (required): "typescript" or "python"
- env_vars: Environment variables to pass
```

### `generate_cursor_config`

Generate Cursor IDE configuration for an MCP server.

```
Arguments:
- server_name (required): Name for the server
- server_path (required): Path to the server file
- language (required): "typescript" or "python"
```

### `analyze_repo_structure`

Analyze a repository to identify extraction sources and capabilities.

```
Arguments:
- github_url (required): The GitHub repository URL
- github_token: GitHub token (optional)
```

### `convert_openapi_to_mcp`

Convert an OpenAPI/Swagger specification directly to MCP tools.

```
Arguments:
- spec (required): The OpenAPI spec content (JSON or YAML)
- format: openapi, swagger, postman, insomnia, har, asyncapi, graphql
- base_url: Override base URL for API calls
```

### `get_tool_template`

Get a starter template for creating a new MCP tool.

```
Arguments:
- tool_name (required): Name for the tool
- description (required): What the tool does
- parameters: Array of parameter definitions
- language: "typescript" or "python"
```

### `generate_openapi_spec`

Generate OpenAPI 3.1 specification from source code (reverse engineering).

```
Arguments:
- files (required): Array of source files to analyze
  - path: File path
  - content: File content
- format: Output format ("json", "yaml", or "both")
- options: Generation options
  - title: API title
  - version: API version
  - baseUrl: Base URL for the API
  - servers: Array of server configurations
```

**Example:**

```json
{
  "files": [
    {
      "path": "routes/users.js",
      "content": "app.get('/users', (req, res) => { ... })"
    }
  ],
  "format": "both",
  "options": {
    "title": "My API",
    "version": "1.0.0"
  }
}
```

### `export_docker`

Generate a Dockerfile, docker-compose.yml and .dockerignore for a server written by github-to-mcp. The files match what the generator writes (TypeScript: `index.ts` and `package.json`, run with Node 22.18 or newer; Python: `server.py` and `requirements.txt`; Go: `main.go` and `go.mod`, built in a multi-stage image). Generated servers speak MCP over stdio and listen on no port, so the image exposes no port and has no health check. Start it with an open stdin: `docker run -i --rm <image>`.

```
Arguments:
- language (required): "typescript", "python" or "go"
- server_name: Name for the Docker service and image (default: "mcp-server")
- env_vars: Environment variables baked into the image, for example API_BASE_URL (not for secrets: pass those with docker run -e)
```

**Example:**

```json
{
  "language": "typescript",
  "server_name": "my-mcp-server",
  "env_vars": {
    "API_BASE_URL": "https://api.example.com"
  }
}
```

Returns the three files, the `docker build` and `docker run -i` commands, and the MCP client entry that starts the container.

### `stream_convert`

Convert a GitHub repository with real-time progress updates (streaming).

```
Arguments:
- github_url (required): GitHub repository URL
- output_language: "typescript", "python" or "go"
- sources: Array of extraction sources
- github_token: GitHub token for private repos
```

Returns a stream of progress events showing:

- Repository cloning
- File analysis
- Tool extraction
- Code generation

### `list_providers`

List all supported AI providers and their MCP configuration formats.

```
Arguments:
- include_examples: Include example configurations (default: true)
```

Returns information about:

- Claude Desktop
- Cursor
- VS Code Copilot
- Continue
- Cline
- Windsurf
- And more...

Each provider includes configuration path, format, and example setup.

### `test_mcp_tool`

Validate an MCP tool definition and generate test inputs: schema checks, mock inputs and edge cases.

```
Arguments:
- tool_definition (required): { name, description, inputSchema }
- generate_mocks: Generate mock input data (default: true)
- generate_edge_cases: Generate edge case inputs (default: true)
- validate_schema: Check the JSON Schema is well formed (default: true)
- output_format: "markdown", "json" or "typescript" (default: markdown)
```

### `monitor_mcp_server`

Start an MCP server and report its health: connection, tool availability and latency, with recommendations.

```
Arguments:
- server_config (required): { command, args, env } used to start the server
- checks: Any of "connection", "tools", "latency", "memory", "all" (default: all)
- timeout_ms: Timeout for the checks (default: 30000)
- tool_samples: Sample calls per tool for latency (default: 3)
- include_recommendations: Include recommendations (default: true)
```

## Available Prompts

| Prompt                    | What it does                                                  |
| ------------------------- | ------------------------------------------------------------- |
| `analyze_api`             | Analyze a REST or GraphQL API and plan the MCP tools to build |
| `debug_tool`              | Diagnose and fix an MCP tool that is not working              |
| `optimize_server`         | Review an MCP server implementation and suggest optimizations |
| `create_tool_suite`       | Design a suite of MCP tools for a use case                    |
| `migrate_to_mcp`          | Guide the migration of existing code to MCP tools             |
| `security_review`         | Security review of an MCP server implementation               |
| `write_documentation`     | Generate documentation for an MCP server                      |
| `compare_implementations` | Compare two MCP implementations                               |

## Available Resources

The server also provides documentation resources:

- `github-to-mcp://docs/quick-start` - Quick start guide
- `github-to-mcp://docs/extraction-sources` - Extraction source documentation
- `github-to-mcp://examples/typescript` - TypeScript MCP server example
- `github-to-mcp://examples/python` - Python MCP server example

## Example Usage

### With Claude Desktop

Once configured, you can ask Claude:

> "Convert the microsoft/playwright GitHub repo into an MCP server"

Claude will use the `convert_repo` tool to generate a complete MCP server implementation.

> "What tools can be extracted from the fastapi/fastapi repository?"

Claude will use `list_extracted_tools` to show you the available tools.

### Direct Execution

```bash
# Run the MCP server
github-to-mcp-server

# With environment variables
GITHUB_TOKEN=your-token github-to-mcp-server
```

## Development

```bash
# Install dependencies
pnpm install

# Build
pnpm build

# Run in development
pnpm dev

# Run tests
pnpm test
```

## License

Copyright 2026 nirholas. All rights reserved. See [LICENSE](LICENSE).
