/**
 * Convert a public GitHub repository into an MCP server, write it to disk,
 * start it, and list its tools over stdio.
 *
 *   node repo-to-mcp-server.mjs https://github.com/octocat/Hello-World
 *
 * Needs network access to api.github.com. Anonymous requests are limited to
 * 60 per hour; set GITHUB_TOKEN to raise that to 5000.
 */
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { generateFromGithub } from '@nirholas/github-to-mcp';
import { listToolsOverStdio } from './lib/stdio.mjs';

const url = process.argv[2];
if (!url) {
  console.error('Usage: node repo-to-mcp-server.mjs <https://github.com/owner/repo>');
  process.exit(2);
}

const outDir = join(fileURLToPath(new URL('./out', import.meta.url)), url.split('/').slice(-2).join('-'));

const result = await generateFromGithub(url, { githubToken: process.env.GITHUB_TOKEN });
await result.save(outDir);
console.log(`Generated ${result.tools.length} tools for ${url}`);
console.log(`Server written to ${outDir}\n`);

const tools = await listToolsOverStdio('node', [join(outDir, 'index.ts')]);
console.log(`The running server exposes ${tools.length} tools over stdio:`);
for (const tool of tools) {
  console.log(`  ${tool.name}: ${tool.description ?? ''}`);
}
