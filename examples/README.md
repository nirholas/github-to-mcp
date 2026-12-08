# Examples

Two runnable examples that show the whole flow: turn something into MCP tools, then talk to the result over stdio the way an MCP client does.

Run everything from a clone of the repository:

```bash
pnpm install
pnpm --filter @github-to-mcp/openapi-parser --filter @nirholas/github-to-mcp build
```

Node.js 22.18 or newer is required (generated servers are TypeScript files that Node runs directly).

## 1. OpenAPI spec to MCP tools (offline)

```bash
cd examples
node openapi-to-tools.mjs
```

Parses `tests/fixtures/openapi/petstore.yaml` and prints one MCP tool per operation, with its HTTP method, path and required parameters:

```
5 MCP tools from .../tests/fixtures/openapi/petstore.yaml

list_pets  (GET /pets)
  parameters: limit, offset  required: none
create_pet  (POST /pets)
  parameters: name, tag  required: name
...
```

Pass your own spec: `node openapi-to-tools.mjs ./my-api.yaml`. The code is `openApiToTools()` in [openapi-to-tools.mjs](openapi-to-tools.mjs), a thin wrapper over `parseSpec()` from `@github-to-mcp/openapi-parser`.

## 2. GitHub repository to a running MCP server

```bash
cd examples
node repo-to-mcp-server.mjs https://github.com/octocat/Hello-World
```

This calls `generateFromGithub()`, writes the server to `examples/out/<owner>-<repo>/`, starts it, and lists its tools over stdio:

```
Generated 4 tools for https://github.com/octocat/Hello-World
The running server exposes 4 tools over stdio:
  get_readme: Get the README content from octocat/Hello-World
  list_files: List files and directories in octocat/Hello-World
  read_file: Read a file from octocat/Hello-World
  search_code: Search for code in octocat/Hello-World
```

It uses the live GitHub API. Anonymous requests are limited to 60 per hour; set `GITHUB_TOKEN` to raise the limit to 5000 (the generated server reads the same variable). The helper in [lib/stdio.mjs](lib/stdio.mjs) has `listToolsOverStdio()` and `callToolOverStdio()` if you want to call a tool, for example `list_files`, on the generated server.

To use the generated server from an MCP client, point the client at `examples/out/<owner>-<repo>/index.ts`:

```json
{
  "mcpServers": {
    "hello-world": {
      "command": "node",
      "args": ["/absolute/path/to/examples/out/octocat-Hello-World/index.ts"]
    }
  }
}
```

## Tests

[tests/examples.test.ts](../tests/examples.test.ts) runs both flows without network access: it checks the Petstore tools and starts a generated server as a child process to list its tools over stdio.
