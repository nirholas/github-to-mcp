/**
 * @fileoverview The published package must be runnable with `npx @nirholas/github-to-mcp`:
 * a bin entry that the build produces with a shebang, and no dependency that
 * only exists inside this workspace (npm cannot resolve `workspace:*` or an
 * unpublished @github-to-mcp/* package, so the install itself would fail).
 */

import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
const pkg = JSON.parse(read('../../package.json'));
const tsupConfig = read('../../tsup.config.ts');

const runCli = (args: string[]): string => {
  const cli = fileURLToPath(new URL('../cli.ts', import.meta.url));
  const tsx = fileURLToPath(new URL('../../node_modules/.bin/tsx', import.meta.url));
  const parser = fileURLToPath(new URL('../../../openapi-parser/src/index.ts', import.meta.url));
  // The CLI imports the workspace parser by package name, which resolves to its built dist.
  // Map it to the source so the check runs on a fresh install without building first.
  const dir = mkdtempSync(join(tmpdir(), 'g2m-bin-'));
  try {
    const tsconfig = join(dir, 'tsconfig.json');
    writeFileSync(tsconfig, JSON.stringify({ compilerOptions: { module: 'esnext', moduleResolution: 'bundler', baseUrl: '/', paths: { '@github-to-mcp/openapi-parser': [parser] } } }));
    return execFileSync(tsx, ['--tsconfig', tsconfig, cli, ...args], { encoding: 'utf8' });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

describe('@nirholas/github-to-mcp package', () => {
  it('declares a bin named after the package that the CLI build emits', () => {
    expect(pkg.bin['github-to-mcp']).toBe('./dist/cli.mjs');
    expect(tsupConfig).toContain("entry: ['src/cli.ts']");
    expect(tsupConfig).toContain('#!/usr/bin/env node');
  });

  it('ships dist so the bin exists in the tarball', () => {
    expect(pkg.files).toContain('dist');
  });

  it('has no runtime dependency that only resolves inside the workspace', () => {
    const deps = Object.entries(pkg.dependencies ?? {}) as [string, string][];
    const bad = deps.filter(([name, range]) => range.startsWith('workspace:') || name.startsWith('@github-to-mcp/'));
    expect(bad).toEqual([]);
  });

  it('bundles the workspace parser into the build instead', () => {
    expect(tsupConfig).toContain('@github-to-mcp/openapi-parser');
    expect(tsupConfig).toContain('noExternal');
  });

  it('prints the package version for --version', () => {
    expect(runCli(['--version']).trim()).toBe(pkg.version);
  }, 60_000);

  it('lists only options that do something: no --watch, which only printed a message', () => {
    const out = runCli(['--help']);
    expect(out).toContain('--output');
    expect(out).not.toMatch(/--watch|-w,/);
  }, 60_000);
});
