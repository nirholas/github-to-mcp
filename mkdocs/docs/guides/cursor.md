# Cursor Integration

Use GitHub to MCP with Cursor IDE for AI-assisted coding with full codebase context.

## Prerequisites

- [Cursor](https://cursor.sh) installed
- A generated MCP server (see [Quick Start](../getting-started/quickstart.md))
- Node.js 18+ installed

## Step 1: Generate Your MCP Server

```bash
npx -y @nirholas/github-to-mcp https://github.com/owner/repo --dir ~/mcp-servers/my-repo
```

## Step 2: Configure Cursor

Cursor reads MCP servers from an `mcp.json` file, not from `settings.json`:

- Global (all projects): `~/.cursor/mcp.json` (on Windows, `%USERPROFILE%\.cursor\mcp.json`)
- One project: `.cursor/mcp.json` in the project root

You can also open it from Cursor under Settings, then Tools & MCP.

Or let the CLI write it for you: `npx -y @nirholas/github-to-mcp install https://github.com/owner/repo --cursor`.

## Step 3: Add MCP Server

Add your MCP server configuration:

```json
{
  "mcpServers": {
    "my-repo": {
      "command": "node",
      "args": ["/Users/yourname/mcp-servers/my-repo/server.mjs"]
    }
  }
}
```

## Step 4: Restart Cursor

1. Close all Cursor windows
2. Relaunch Cursor
3. The MCP tools should now be available

## Using MCP with Cursor

### In Chat (Cmd+L)

Ask questions about the connected repository:

> **You:** How does the authentication middleware work?
>
> **Cursor:** _Uses MCP tools to search and read files_ The authentication middleware in this repo...

### In Composer (Cmd+K)

Reference MCP tools when generating code:

> **You:** Create a new endpoint similar to the existing /users endpoint
>
> **Cursor:** _Uses `search_code` to find the users endpoint, `read_file` to understand the pattern_

### Context Awareness

With MCP connected, Cursor can:

- Search the entire repository for relevant code
- Understand API patterns and conventions
- Find related implementations
- Reference documentation

## Multiple Repositories

Configure multiple repos for cross-codebase AI assistance:

```json
{
  "mcpServers": {
    "frontend": {
      "command": "node",
      "args": ["/path/to/frontend-mcp/server.mjs"]
    },
    "backend": {
      "command": "node",
      "args": ["/path/to/backend-mcp/server.mjs"]
    },
    "shared-lib": {
      "command": "node",
      "args": ["/path/to/shared-mcp/server.mjs"]
    }
  }
}
```

## Workflow Tips

### 1. Connect External Dependencies

Generate MCP servers for libraries you use:

```bash
# Your project's main dependency
npx -y @nirholas/github-to-mcp https://github.com/prisma/prisma --dir ~/mcp-servers/prisma
```

Then ask Cursor about Prisma patterns while coding.

### 2. Reference Documentation Repos

```bash
npx -y @nirholas/github-to-mcp https://github.com/vercel/next.js --dir ~/mcp-servers/nextjs
```

Ask about Next.js best practices with real code context.

### 3. Keep Servers Updated

When dependencies update, regenerate:

```bash
npx -y @nirholas/github-to-mcp https://github.com/prisma/prisma --dir ~/mcp-servers/prisma
```

## Troubleshooting

### MCP Not Working

1. Check Cursor version (MCP requires recent versions)
2. Verify the config file location
3. Test the server standalone:
   ```bash
   node ~/mcp-servers/my-repo/server.mjs
   ```

### Slow Responses

For large repos, optimize your MCP server:

```bash
npx -y @nirholas/github-to-mcp <url> \
  --sources openapi,code \
  --dir ~/mcp-servers/my-repo
```

### Permission Errors

On macOS, you may need to allow Node.js:

1. System Preferences → Security & Privacy
2. Allow `node` to run

---

## Best Practices

1. **Local repos first** - For your active project, use Cursor's built-in context
2. **MCP for external** - Use MCP for dependencies and reference repos
3. **Selective tools** - Exclude unused tools for faster responses
4. **Keep servers lean** - Don't generate servers for massive repos unless needed

---

## Next Steps

- [VS Code Integration](vscode.md)
- [Custom Tools](custom-tools.md)
- [Batch Conversion](batch.md) - Generate multiple servers at once
