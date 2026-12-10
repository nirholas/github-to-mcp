/**
 * The VS Code extension's package.json against its code: every command it contributes is
 * registered, every command it runs is contributed, every setting it contributes is read, and
 * no leftover of the old stub writer remains. A string scan of the sources, because the
 * extension cannot be loaded without VS Code.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const DIR = resolve(process.env.VSCODE_EXT_DIR ?? join(__dirname, '..', 'apps', 'vscode'));
const manifest = JSON.parse(readFileSync(join(DIR, 'package.json'), 'utf8'));

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.ts$/.test(name) && !/\.d\.ts$/.test(name) ? [path] : [];
  });
}

const files = sourceFiles(join(DIR, 'src'));
const sources = files.map((file) => ({ file, text: readFileSync(file, 'utf8') }));
const allText = sources.map((s) => s.text).join('\n');

const commands: string[] = manifest.contributes.commands.map((c: { command: string }) => c.command);
const settings: string[] = Object.keys(manifest.contributes.configuration.properties);

describe('commands', () => {
  it('every contributed command is registered in the code', () => {
    const registered = [...allText.matchAll(/registerCommand\(\s*'([^']+)'/g)].map((m) => m[1]);
    expect(commands.filter((id) => !registered.includes(id))).toEqual([]);
  });

  it('every command the code registers or runs is contributed', () => {
    const used = [
      ...allText.matchAll(/(?:registerCommand|executeCommand)(?:<[^>]*>)?\(\s*'(github-to-mcp\.[^']+)'/g),
    ].map((m) => m[1]);
    // VS Code creates <viewId>.focus for every contributed view.
    const viewFocus = (Object.values(manifest.contributes.views) as { id: string }[][])
      .flat()
      .map((view) => `${view.id}.focus`);
    expect(
      [...new Set(used)].filter((id) => !commands.includes(id) && !viewFocus.includes(id))
    ).toEqual([]);
  });

  it('menus and keybindings point at contributed commands', () => {
    const referenced = [
      ...manifest.contributes.keybindings.map((k: { command: string }) => k.command),
      ...Object.values(manifest.contributes.menus as Record<string, { command: string }[]>)
        .flat()
        .map((m) => m.command),
    ].filter((id: string) => id.startsWith('github-to-mcp.'));
    expect(referenced.filter((id: string) => !commands.includes(id))).toEqual([]);
  });
});

describe('settings', () => {
  it('every contributed setting is read by the code', () => {
    const unread = settings.filter((key) => {
      const name = key.replace('github-to-mcp.', '');
      return !new RegExp(`\\.get(?:<[^>]*>)?\\(\\s*'${name}'`).test(allText);
    });
    expect(unread).toEqual([]);
  });

  it('every runtime the setting offers is one the exporter can write', () => {
    const runtime = manifest.contributes.configuration.properties['github-to-mcp.defaultRuntime'];
    expect(runtime.enum).toEqual(['typescript', 'python']);
    expect(runtime.enum).toContain(runtime.default);
  });
});

describe('no remains of the old stub writer', () => {
  it('has no stub text, TODOs or not-yet-implemented handlers in the sources', () => {
    expect(allText).not.toMatch(/not yet implemented|implement later|TODO/i);
  });

  it('never points a client at a file the generator does not write', () => {
    expect(allText).not.toMatch(/index\.js/);
    expect(allText).not.toMatch(/-mcp\/index/);
    expect(allText).not.toMatch(/mcp:\s*\{\s*servers/);
  });

  it('has no hand-written type declarations shadowing the core package', () => {
    expect(existsSync(join(DIR, 'src', 'global.d.ts'))).toBe(false);
  });

  it('has no Test Tool button that tests nothing', () => {
    expect(allText).not.toMatch(/Test Tool|testTool|Testing tool/);
  });

  it('does not call a fixed list of repositories a registry', () => {
    const titles = manifest.contributes.commands.map((c: { title: string }) => c.title).join('\n');
    expect(titles).not.toMatch(/Registry/i);
  });
});
