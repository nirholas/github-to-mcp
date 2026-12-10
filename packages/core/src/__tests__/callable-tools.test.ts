/**
 * A generated server registers a tool only when its handler can run. Tools found in a README or in
 * source code used to call an `api` or `sdk` object that the server never defines (a ReferenceError
 * on the first call) or, in Python, a "TODO: Implement" echo. Those tools are now either given a
 * real HTTP handler (when the README shows the request) or left out and reported as skipped.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { spawnSync } from 'node:child_process';
import ts from 'typescript';
import { GithubToMcpGenerator } from '../index';
import { ReadmeExtractor } from '../readme-extractor';
import { CodeExtractor } from '../code-extractor';
import { selectTools, summarizeSkipped } from '../callable';
import type { ExtractedTool, SkippedTool } from '../types';

const README = `# Acme

## Available Tools

- **GetWidget**: Fetch a widget by id
- **list_widgets**: List widgets

## Create a widget

\`\`\`bash
curl -X POST https://api.acme.test/v1/widgets \\
  -H "Authorization: Bearer $ACME_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{"name": "sprocket", "size": 3}'
\`\`\`

## Fetch a widget

\`\`\`js
const res = await fetch(\`https://api.acme.test/v1/widgets/\${id}\`, { headers: { 'X-Api-Key': process.env.ACME_KEY } });
\`\`\`

## Use the client

\`\`\`js
const widgets = await client.widgets.list({ limit: 5 });
\`\`\`

## As an MCP server

\`\`\`python
@mcp.tool(name="py_tool", description="A python tool")
def py_tool(): ...
\`\`\`
`;

const SOURCE = `
export class AcmeClient {
  /** Get a user by id */
  async getUser(id: string): Promise<User> {
    return await this.request('/users/' + id);
  }
}
`;

type Internals = {
  github: { findApiSpecs(): Promise<unknown[]> };
  generateCode(tools: ExtractedTool[], repo: string, owner: string, language?: 'typescript' | 'python'): string;
  generateUniversalTools(owner: string, repo: string): ExtractedTool[];
  saveToFiles(tools: ExtractedTool[], repo: string, owner: string, dir: string, skipped?: SkippedTool[]): Promise<void>;
};

let generator: Internals;
let tools: ExtractedTool[];

beforeAll(async () => {
  generator = new GithubToMcpGenerator() as unknown as Internals;
  const readmeTools = await new ReadmeExtractor().extract(README);
  const codeTools = await new CodeExtractor().extract(SOURCE, 'src/client.ts');
  tools = [...readmeTools, ...codeTools, ...generator.generateUniversalTools('acme', 'acme')];
});

/** Names the emitted TypeScript uses without defining, as the compiler sees them */
function undefinedNames(code: string): string[] {
  const host = ts.createCompilerHost({});
  const original = host.getSourceFile.bind(host);
  host.getSourceFile = (name, ...rest) =>
    name === 'server.ts' ? ts.createSourceFile(name, code, ts.ScriptTarget.ES2022, true) : original(name, ...rest);
  host.fileExists = name => name === 'server.ts' || ts.sys.fileExists(name);
  host.readFile = name => (name === 'server.ts' ? code : ts.sys.readFile(name));
  const program = ts.createProgram(['server.ts'], { noEmit: true, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, types: [], lib: ['lib.es2022.d.ts', 'lib.dom.d.ts'], skipLibCheck: true }, host);
  return program
    .getSemanticDiagnostics(program.getSourceFile('server.ts'))
    .filter(d => d.code === 2304 || d.code === 2552)
    .map(d => ts.flattenDiagnosticMessageText(d.messageText, '\n'));
}

describe('the tools the extractors find', () => {
  it('include README and source tools that carry no executable code', () => {
    const names = tools.map(t => t.name);
    expect(names).toEqual(expect.arrayContaining(['GetWidget', 'list_widgets', 'py_tool', 'get_user']));
  });

  it('turn the README curl and fetch examples into tools with a real HTTP request', () => {
    const post = tools.find(t => t.http?.method === 'POST' && t.http.path === '/v1/widgets');
    expect(post, 'curl example').toBeDefined();
    expect(post!.http!.baseUrl).toBe('https://api.acme.test');
    expect(post!.http!.auth).toMatchObject({ kind: 'bearer', env: 'ACME_TOKEN' });
    expect(post!.inputSchema.properties).toHaveProperty('name');
    const get = tools.find(t => t.http?.method === 'GET' && t.http.path === '/v1/widgets/{id}');
    expect(get, 'fetch example').toBeDefined();
    expect(get!.http!.auth).toMatchObject({ kind: 'header', name: 'X-Api-Key', env: 'ACME_KEY' });
    expect(get!.inputSchema.required).toContain('id');
  });

  it('give no tool an implementation that calls an object the server never defines', () => {
    for (const tool of tools) {
      expect(tool.implementation ?? '', tool.name).not.toMatch(/await (?:api|sdk)\./);
    }
  });
});

describe('the generated TypeScript server', () => {
  let code: string;
  beforeAll(() => {
    code = generator.generateCode(tools, 'acme', 'acme');
  });

  it('refers only to names it defines', () => {
    expect(undefinedNames(code)).toEqual([]);
  });

  it('registers exactly the tools it can run', () => {
    const registered = [...code.matchAll(/case ("[^"]+"):/g)].map(m => JSON.parse(m[1]));
    expect(registered.sort()).toEqual(
      ['get_readme', 'list_files', 'post_v1_widgets', 'get_v1_widgets_by_id', 'read_file', 'search_code'].sort(),
    );
  });

  it('contains no placeholder text', () => {
    expect(code).not.toMatch(/\bTODO\b|not implemented|Auto-generated implementation/i);
  });
});

describe('the generated Python server', () => {
  const hasPython = spawnSync('python3', ['--version']).status === 0;
  let code: string;
  beforeAll(() => {
    code = generator.generateCode(tools, 'acme', 'acme', 'python');
  });

  it('contains no placeholder text and no handler for a tool it cannot run', () => {
    expect(code).not.toMatch(/\bTODO\b|not implemented/i);
    for (const name of ['GetWidget', 'list_widgets', 'py_tool', 'get_user']) {
      expect(code, name).not.toContain(`"${name}"`);
    }
  });

  it.skipIf(!hasPython)('refers only to names it defines', () => {
    const script = `
import builtins, symtable, sys
source = sys.stdin.read()
top = symtable.symtable(source, "server.py", "exec")
defined = set(dir(builtins)) | {s.get_name() for s in top.get_symbols() if s.is_assigned() or s.is_imported() or s.is_namespace()}
missing = set()
def walk(table):
    for s in table.get_symbols():
        if s.is_global() and s.is_referenced() and s.get_name() not in defined:
            missing.add(s.get_name())
    for child in table.get_children():
        walk(child)
walk(top)
print(",".join(sorted(missing)))
`;
    const result = spawnSync('python3', ['-I', '-c', script], { input: code, encoding: 'utf8' });
    expect(result.stderr).toBe('');
    expect(result.stdout.trim()).toBe('');
  });
});

describe('reporting what was left out', () => {
  it('lists each skipped tool with the reason, and counts them against the tools found', () => {
    const { tools: kept, skipped } = selectTools(tools, found => found);
    expect(kept.map(t => t.name).sort()).toEqual(
      ['get_readme', 'get_v1_widgets_by_id', 'list_files', 'post_v1_widgets', 'read_file', 'search_code'].sort(),
    );
    expect(skipped.map(s => s.name).sort()).toEqual(['GetWidget', 'get_user', 'list', 'list_widgets', 'py_tool'].sort());
    for (const entry of skipped) {
      expect(entry.reason).toBe('no callable implementation');
      expect(entry.detail.length).toBeGreaterThan(10);
    }
    expect(summarizeSkipped(kept.length + skipped.length, skipped.length)).toBe(
      '11 tools found, 5 skipped: no callable implementation',
    );
  });

  it('is written into the README of a saved server', async () => {
    const { mkdtemp, readFile, rm } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const dir = await mkdtemp(join(tmpdir(), 'g2m-skipped-'));
    try {
      const { tools: kept, skipped } = selectTools(tools, found => found);
      await generator.saveToFiles(kept, 'acme', 'acme', dir, skipped);
      const readme = await readFile(join(dir, 'README.md'), 'utf8');
      expect(readme).toContain('## Not included');
      expect(readme).toContain('`get_user`');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('what the CLI prints about skipped tools', () => {
  it('says how many tools were found and skipped, then names each one with its reason', async () => {
    const { describeGenerated, skippedLines } = await import('../callable');
    const { tools: kept, skipped } = selectTools(tools, found => found);
    expect(describeGenerated('acme', kept.length, skipped.length)).toBe(
      'Generated 6 tools from acme (11 tools found, 5 skipped: no callable implementation)',
    );
    const lines = skippedLines(skipped);
    expect(lines[0]).toBe('Skipped 5 (no callable implementation):');
    expect(lines).toHaveLength(6);
    expect(lines.join('\n')).toMatch(/get_user \[code\]: .*source defines get_user/);
  });

  it('prints nothing extra when every tool was registered', async () => {
    const { describeGenerated, skippedLines } = await import('../callable');
    expect(describeGenerated('acme', 4, 0)).toBe('Generated 4 tools from acme');
    expect(skippedLines([])).toEqual([]);
  });
});
