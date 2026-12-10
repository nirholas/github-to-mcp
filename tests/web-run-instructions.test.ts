/**
 * The web app tells people how to run a downloaded server. The generated TypeScript server is
 * `index.ts` (run with `node index.ts`), the Python one is `server.py`, and no npm package named
 * after the repository is ever published. Instructions naming any other file or package send the
 * reader to something that does not exist.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(__dirname, '..', 'apps', 'web');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (entry === 'node_modules' || entry === '.next') return [];
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(entry) ? [path] : [];
  });
}

const files = ['app', 'components', 'hooks', 'lib'].flatMap((d) => sourceFiles(join(root, d)));

const wrongInstructions: Array<[string, RegExp]> = [
  ['a server file name the generator never writes', /-mcp-server\.(ts|js)\b/],
  ['running the TypeScript server through tsx with a made-up name', /npx tsx <name>/],
  ['an npm package for the converted repository', /@github-to-mcp\/\$\{/],
  ['a Python module the generator never writes', /python', \[?'-m'|-m', safeName/],
];

describe('web copy about running a generated server', () => {
  it.each(wrongInstructions)('has no instruction that names %s', (_what, pattern) => {
    const hits = files.filter((file) => pattern.test(readFileSync(file, 'utf8')));
    expect(hits.map((file) => file.slice(root.length + 1))).toEqual([]);
  });
});

describe('the MCP server quick-start resource', () => {
  const source = readFileSync(resolve(__dirname, '..', 'packages', 'mcp-server', 'src', 'index.ts'), 'utf8');

  it('names only CLI flags the CLI has and a server file the generator writes', () => {
    expect(source).not.toMatch(/github-to-mcp https:\/\/github\.com\/owner\/repo --language/);
    expect(source).not.toMatch(/--output \.\/mcp-server\.ts/);
    expect(source).not.toMatch(/"args": \["\.\/mcp-server\.js"\]/);
  });
});
