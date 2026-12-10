# Getting started with github-to-mcp

Convert any GitHub repository into an MCP server

## Install

Node.js 22.20 or newer (or 24.5 or newer) is required. Run the published CLI with no install:

```bash
npx -y @nirholas/github-to-mcp https://github.com/octocat/Hello-World
```

To work on the CLI itself, build it from a clone (pnpm 10 required):

```bash
git clone https://github.com/nirholas/github-to-mcp.git
cd github-to-mcp
pnpm install
pnpm --filter @github-to-mcp/openapi-parser --filter @nirholas/github-to-mcp build
node packages/core/dist/cli.mjs https://github.com/octocat/Hello-World
```

The server is written to `./mcp-tools/Hello-World/`. Run `npm install && npm start` inside it.

## Develop

Repository scripts, run from the clone:

| Command | Runs |
|---|---|
| `npm run dev` | `pnpm --filter web dev` |
| `npm run build` | `pnpm -r build` |
| `npm run lint` | `pnpm -r lint` |
| `npm run test` | `vitest run` |
| `npm run typecheck` | `pnpm -r typecheck` |

## Next steps

- [Examples](./examples.md) shows runnable snippets.
- The [README](https://github.com/nirholas/github-to-mcp#readme) is the complete reference.
- Found a problem? [Open an issue](https://github.com/nirholas/github-to-mcp/issues).
