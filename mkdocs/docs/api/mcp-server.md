# MCP Server

`@nirholas/github-to-mcp-server` is an MCP server that converts GitHub repositories and OpenAPI specs into MCP servers from inside an AI assistant. It runs over stdio and provides 14 tools, 4 resources and 8 prompts.

## Installation

```bash
npx -y @nirholas/github-to-mcp-server
```

Or install it globally and run the `github-to-mcp-server` binary:

```bash
npm install -g @nirholas/github-to-mcp-server
github-to-mcp-server
```

Requires Node.js 22.20+ or 24.5+.

## Client configuration

```json
{
  "mcpServers": {
    "github-to-mcp": {
      "command": "npx",
      "args": ["-y", "@nirholas/github-to-mcp-server"],
      "env": { "GITHUB_TOKEN": "ghp_xxxx" }
    }
  }
}
```

`GITHUB_TOKEN` is optional. It raises the GitHub API limit from 60 to 5,000 requests per hour and makes private repositories readable. Tools that accept a `github_token` argument use it in place of the variable.

## Tools

| Tool                     | What it does                                                                                 |
| ------------------------ | -------------------------------------------------------------------------------------------- |
| `convert_repo`           | Convert a GitHub repository into a complete MCP server (TypeScript, Python or Go)            |
| `list_extracted_tools`   | Preview the tools a repository would yield without generating code                           |
| `analyze_repo_structure` | Classify a repository and list its extraction sources                                        |
| `convert_openapi_to_mcp` | Convert an OpenAPI, Swagger, Postman, Insomnia, HAR, AsyncAPI or GraphQL spec into MCP tools |
| `generate_openapi_spec`  | Reverse-engineer an OpenAPI 3.1 spec from source files                                       |
| `validate_mcp_server`    | Check MCP server code for correctness and best practices                                     |
| `get_tool_template`      | Starter template for a new MCP tool                                                          |
| `generate_claude_config` | Claude Desktop config for a server                                                           |
| `generate_cursor_config` | Cursor config for a server                                                                   |
| `export_docker`          | Dockerfile, docker-compose.yml and .dockerignore for a server                                |
| `stream_convert`         | Convert a repository with progress events                                                    |
| `list_providers`         | Supported AI clients and their MCP config formats                                            |
| `test_mcp_tool`          | Validate a tool definition and generate mock and edge-case inputs                            |
| `monitor_mcp_server`     | Start an MCP server and report connection, tool and latency health                           |

Argument details for each tool are in the [package README](https://github.com/nirholas/github-to-mcp/tree/main/packages/mcp-server#readme).

## Resources

- `github-to-mcp://docs/quick-start`
- `github-to-mcp://docs/extraction-sources`
- `github-to-mcp://examples/typescript`
- `github-to-mcp://examples/python`

## Prompts

`analyze_api`, `debug_tool`, `optimize_server`, `create_tool_suite`, `migrate_to_mcp`, `security_review`, `write_documentation`, `compare_implementations`.

## Embedding the server

The package exports the configured `server` (an MCP SDK `Server`) and the `TOOLS` array, so you can connect it to any transport:

```typescript
import { server, TOOLS } from '@nirholas/github-to-mcp-server';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';

console.error(`${TOOLS.length} tools`);
await server.connect(new StdioServerTransport());
```

Importing the package does not start it; only running the `github-to-mcp-server` binary does.

---

## See Also

- [Core API](core.md) - Main library
- [Claude Desktop](../guides/claude-desktop.md) - Integration guide
- [MCP Protocol](../concepts/mcp-protocol.md) - Protocol details
