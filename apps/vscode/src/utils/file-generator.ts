/**
 * @fileoverview Writes an exported MCP server into a folder. The files are the ones the core
 * generator rendered at conversion time (the same files `github-to-mcp` writes on the command
 * line), so an exported server has the real handlers, `package.json` or `requirements.txt`,
 * and a README. This module only chooses a folder and writes them.
 * @copyright Copyright (c) 2024-2026 nirholas
 * @license MIT
 */

import * as vscode from 'vscode';
import * as os from 'os';
import * as path from 'path';
import type { ConversionResult, ServerRuntime } from './types';
import {
  clientConfigJson,
  resolveRuntime,
  serverDirName,
  serverFilesFor,
} from './server-files';

export interface GeneratedFiles {
  /** Folder the server was written to */
  serverDir: string;
  /** The file an MCP client starts (`index.ts` or `server.py`) */
  serverFile: string;
  /** Every file written, as absolute paths */
  files: string[];
  runtime: ServerRuntime;
  /** Claude Desktop config JSON that starts this server */
  configSnippet: string;
}

export interface GeneratorOptions {
  /** Folder to create the server folder in. Defaults to the `defaultOutputDirectory` setting, then a picker. */
  outputDir?: string;
  /** Defaults to the `defaultRuntime` setting. */
  runtime?: ServerRuntime;
}

/** The language the user chose in settings. */
export function configuredRuntime(): ServerRuntime {
  return resolveRuntime(vscode.workspace.getConfiguration('github-to-mcp').get<string>('defaultRuntime'));
}

/**
 * Write the files of a conversion into `<outputDir>/<owner>-<repo>/`.
 * Asks before overwriting a folder that already exists.
 */
export async function writeServerFiles(
  item: ConversionResult,
  outputDir: string,
  runtime: ServerRuntime
): Promise<GeneratedFiles> {
  const { files, entry } = serverFilesFor(item, runtime);
  const name = serverDirName(item.repoName);
  const serverDir = path.join(outputDir, name);

  if (await exists(serverDir)) {
    const answer = await vscode.window.showWarningMessage(
      `${serverDir} already exists. Overwrite the generated files in it?`,
      { modal: true },
      'Overwrite'
    );
    if (answer !== 'Overwrite') {
      throw new Error('Export cancelled');
    }
  }

  await vscode.workspace.fs.createDirectory(vscode.Uri.file(serverDir));

  const written: string[] = [];
  for (const [fileName, content] of Object.entries(files)) {
    const target = path.resolve(serverDir, fileName);
    if (!target.startsWith(path.resolve(serverDir) + path.sep)) {
      throw new Error(`Refusing to write ${fileName}: it is outside the server folder`);
    }
    await vscode.workspace.fs.createDirectory(vscode.Uri.file(path.dirname(target)));
    await vscode.workspace.fs.writeFile(vscode.Uri.file(target), Buffer.from(content, 'utf-8'));
    written.push(target);
  }

  const serverFile = path.join(serverDir, entry);
  return {
    serverDir,
    serverFile,
    files: written,
    runtime,
    configSnippet: clientConfigJson(name, serverFile, runtime, 'claude'),
  };
}

/**
 * Export a conversion and open its entry file.
 */
export async function generateMcpServerFiles(
  item: ConversionResult,
  options: GeneratorOptions = {}
): Promise<GeneratedFiles> {
  const runtime = options.runtime ?? configuredRuntime();
  // Fail on an old history entry before asking where to write.
  serverFilesFor(item, runtime);

  const outputDir = options.outputDir || (await chooseOutputDirectory(serverDirName(item.repoName)));
  if (!outputDir) {
    throw new Error('Export cancelled');
  }

  const generated = await writeServerFiles(item, outputDir, runtime);

  const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(generated.serverFile));
  await vscode.window.showTextDocument(doc);

  return generated;
}

/** The `defaultOutputDirectory` setting, or a picker over the workspace folders, `~/.mcp-servers` and a folder dialog. */
export async function chooseOutputDirectory(serverName: string): Promise<string | null> {
  const configured = vscode.workspace
    .getConfiguration('github-to-mcp')
    .get<string>('defaultOutputDirectory');
  if (configured && configured.trim()) {
    return expandHome(configured.trim());
  }
  return pickOutputDirectory(serverName);
}

function expandHome(dir: string): string {
  return dir === '~' || dir.startsWith('~/') || dir.startsWith('~\\')
    ? path.join(os.homedir(), dir.slice(1))
    : dir;
}

async function exists(dir: string): Promise<boolean> {
  try {
    await vscode.workspace.fs.stat(vscode.Uri.file(dir));
    return true;
  } catch {
    return false;
  }
}

async function pickOutputDirectory(serverName: string): Promise<string | null> {
  type Choice = vscode.QuickPickItem & { dir?: string };
  const choices: Choice[] = [];

  for (const folder of vscode.workspace.workspaceFolders ?? []) {
    choices.push({
      label: `$(folder) ${folder.name}`,
      description: folder.uri.fsPath,
      detail: 'Create in workspace folder',
      dir: folder.uri.fsPath,
    });
  }

  const home = path.join(os.homedir(), '.mcp-servers');
  choices.push({
    label: '$(home) Home Directory',
    description: home,
    detail: 'Create in ~/.mcp-servers',
    dir: home,
  });
  choices.push({
    label: '$(folder-opened) Choose Location...',
    detail: 'Select a custom directory',
  });

  const selection = await vscode.window.showQuickPick(choices, {
    placeHolder: `Where should the ${serverName} server be created?`,
    title: 'Select Output Directory',
  });
  if (!selection) {
    return null;
  }
  if (selection.dir) {
    return selection.dir;
  }

  const folders = await vscode.window.showOpenDialog({
    canSelectFolders: true,
    canSelectFiles: false,
    canSelectMany: false,
    title: 'Select output directory',
  });
  return folders && folders.length > 0 ? folders[0].fsPath : null;
}
