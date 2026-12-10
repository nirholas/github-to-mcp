# @nirholas/github-to-mcp

[![npm](https://img.shields.io/npm/v/@nirholas/github-to-mcp)](https://www.npmjs.com/package/@nirholas/github-to-mcp)

`@nirholas/github-to-mcp` is a CLI and library that converts a GitHub repository into a Model Context Protocol (MCP) server. It classifies the repository, extracts tools from OpenAPI/Swagger specs, GraphQL schemas, source code and the README, and writes a TypeScript or Python server.

```bash
npx -y @nirholas/github-to-mcp https://github.com/stripe/stripe-node
```

Requires Node.js 22.20+ or 24.5+.

## CLI

```bash
# Write a TypeScript server to ./mcp-tools
npx -y @nirholas/github-to-mcp https://github.com/owner/repo

# Choose the output directory and language (typescript, python, go or json)
npx -y @nirholas/github-to-mcp https://github.com/owner/repo --dir ./my-server --output python

# Only some extraction sources (default: readme,openapi,code)
npx -y @nirholas/github-to-mcp https://github.com/owner/repo --sources openapi,readme

# Several repositories from a file, one URL per line
npx -y @nirholas/github-to-mcp --file repos.txt

# Validate a generated server
npx -y @nirholas/github-to-mcp validate ./mcp-tools/server.ts
```

Set `GITHUB_TOKEN` (or pass `--token`) to raise the GitHub API limit from 60 to 5,000 requests per hour and to read private repositories. `npx -y @nirholas/github-to-mcp --help` lists every option.

## Library

```typescript
import { generateFromGithub } from '@nirholas/github-to-mcp';

const result = await generateFromGithub('https://github.com/stripe/stripe-node', {
  sources: ['openapi', 'readme', 'code'],
  outputLanguage: 'typescript',
});

console.log(result.classification, `${result.tools.length} tools`);
await result.save('./my-mcp-server');
```

`GithubToMcpGenerator` gives the same pipeline as a class, and `generateFromGithubBatch(urls)` converts several repositories at once.

## Use it from an AI assistant

[`@nirholas/github-to-mcp-server`](https://www.npmjs.com/package/@nirholas/github-to-mcp-server) runs this converter as an MCP server for Claude, Cursor and other MCP clients: `npx -y @nirholas/github-to-mcp-server`.

## Links

- Repository and full documentation: https://github.com/nirholas/github-to-mcp
- Web app: https://github-to-mcp.modelcontextprotocol.name
- Issues: https://github.com/nirholas/github-to-mcp/issues

## License

Copyright 2026 nirholas. All rights reserved. See [LICENSE](LICENSE).
