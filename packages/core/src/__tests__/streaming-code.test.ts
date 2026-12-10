/**
 * The streaming pipeline reads the repository's source files the same way generate() does. It used
 * to call searchCode and getFile on the GitHub client, neither of which exists, and swallowed the
 * resulting error, so a repository's code tools and an MCP server's own tools never showed up.
 */
import { describe, it, expect, vi } from 'vitest';
import { streamToResult } from '../streaming';

const README = '# Acme MCP\n\nAn MCP server for Acme.\n';

const PYTHON = `from mcp.server.fastmcp import FastMCP
mcp = FastMCP("acme")

@mcp.tool(name="search_items", description="Search the item catalog")
def search_items(query: str) -> str:
    return query
`;

const TYPESCRIPT = `import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
const server = new McpServer({ name: 'acme', version: '1.0.0' });
server.tool("lookup_order", "Look up an order by id", {}, async () => ({ content: [] }));
`;

const files = [
  { path: 'src/catalog.py', content: PYTHON },
  { path: 'src/server.ts', content: TYPESCRIPT },
  { path: 'src/catalog.test.py', content: PYTHON.replace('search_items', 'search_in_tests') },
];

vi.mock('../github-client', () => ({
  GithubClient: class {
    parseGithubUrl() {
      return { owner: 'acme', repo: 'widgets' };
    }
    async getRepoMetadata() {
      return { stars: 1, language: 'Python', license: 'MIT', description: 'An MCP server for Acme' };
    }
    async getReadme() {
      return README;
    }
    async findApiSpecs() {
      return [];
    }
    async searchFiles() {
      return files;
    }
    async getFileContent() {
      return null;
    }
    async listDirectory() {
      return [];
    }
  },
}));

describe('streaming code discovery', () => {
  it('finds the tools defined in source files and skips test files', async () => {
    const result = await streamToResult('https://github.com/acme/widgets', { sources: ['code'] });
    const names = result!.skipped.filter(s => s.source === 'code').map(s => s.name);
    expect(names).toContain('search_items');
    expect(names).not.toContain('search_in_tests');
  });

  it('introspects an existing MCP server for the tools it registers', async () => {
    const result = await streamToResult('https://github.com/acme/widgets', { sources: ['readme'] });
    const introspected = result!.skipped.filter(s => s.source === 'mcp-introspect').map(s => s.name);
    expect(introspected).toContain('lookup_order');
  });
});
