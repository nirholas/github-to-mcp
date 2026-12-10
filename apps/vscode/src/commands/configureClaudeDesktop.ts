/**
 * @fileoverview Command to auto-configure Claude Desktop with MCP servers
 * @copyright Copyright (c) 2024-2026 nirholas
 * @license MIT
 */

import * as vscode from 'vscode';
import * as os from 'os';
import * as path from 'path';
import { StorageService, ConversionResult } from '../utils/storage';
import { writeServerFiles, chooseOutputDirectory, configuredRuntime } from '../utils/file-generator';
import { launchCommand, serverDirName } from '../utils/server-files';

interface ClaudeDesktopConfig {
  mcpServers?: Record<string, McpServerConfig>;
}

interface McpServerConfig {
  command: string;
  args?: string[];
  env?: Record<string, string>;
}

/**
 * Auto-configure Claude Desktop with MCP servers
 */
export async function configureClaudeDesktopCommand(
  storage: StorageService
): Promise<void> {
  // Get conversion history
  const history = storage.getHistory();

  if (history.length === 0) {
    const response = await vscode.window.showWarningMessage(
      'No converted MCP servers found. Would you like to convert a repository first?',
      'Convert Repository',
      'Cancel'
    );

    if (response === 'Convert Repository') {
      vscode.commands.executeCommand('github-to-mcp.convertFromUrl');
    }
    return;
  }

  // Let user select which servers to configure
  const serverItems = history.map(item => ({
    label: item.repoName,
    description: `${item.toolCount} tools`,
    picked: false,
    result: item
  }));

  const selectedItems = await vscode.window.showQuickPick(serverItems, {
    canPickMany: true,
    placeHolder: 'Select MCP servers to add to Claude Desktop',
    title: 'Configure Claude Desktop'
  });

  if (!selectedItems || selectedItems.length === 0) {
    return;
  }

  // Get Claude Desktop config path
  const configPath = getClaudeDesktopConfigPath();
  
  if (!configPath) {
    vscode.window.showErrorMessage('Could not determine Claude Desktop config location for your platform.');
    return;
  }

  // A missing config is created. One that exists but cannot be parsed is left alone, because
  // writing it back would delete whatever the user has in it.
  const configUri = vscode.Uri.file(configPath);
  let existingConfig: ClaudeDesktopConfig = {};

  const existingText = await readIfExists(configUri);
  if (existingText !== undefined && existingText.trim() !== '') {
    try {
      existingConfig = JSON.parse(existingText);
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'invalid JSON';
      vscode.window.showErrorMessage(
        `Claude Desktop config at ${configPath} is not valid JSON (${reason}). Fix it, then run this command again. Nothing was changed.`
      );
      return;
    }
  }

  // Initialize mcpServers if not present
  if (!existingConfig.mcpServers) {
    existingConfig.mcpServers = {};
  }

  // Ask user for output directory
  const outputDir = await chooseOutputDirectory('MCP servers');
  if (!outputDir) {
    return;
  }

  // Generate and save MCP server files, then add to config
  const addedServers: string[] = [];
  const errors: string[] = [];

  for (const item of selectedItems) {
    const result = item.result as ConversionResult;
    const serverName = serverDirName(result.repoName);

    try {
      // Write the files the core generator rendered, then point Claude Desktop at them
      const runtime = configuredRuntime();
      const written = await writeServerFiles(result, outputDir, runtime);
      storage.updateConversion(result.id, { exportDir: written.serverDir });

      existingConfig.mcpServers![serverName] = launchCommand(runtime, written.serverFile);

      addedServers.push(serverName);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unknown error';
      errors.push(`${serverName}: ${msg}`);
    }
  }

  // Write updated config
  try {
    // Ensure config directory exists
    const configDir = path.dirname(configPath);
    await vscode.workspace.fs.createDirectory(vscode.Uri.file(configDir));

    // Write config file
    await vscode.workspace.fs.writeFile(
      configUri,
      Buffer.from(JSON.stringify(existingConfig, null, 2), 'utf-8')
    );

    // Show results
    if (addedServers.length > 0) {
      const message = `Added ${addedServers.length} MCP server(s) to Claude Desktop config. Each needs "npm install" (TypeScript, Node 22.18 or newer) or "pip install -r requirements.txt" (Python) in its folder first.`;
      const action = await vscode.window.showInformationMessage(
        message,
        'Open Config',
        'Restart Claude Desktop',
        'Done'
      );

      if (action === 'Open Config') {
        const doc = await vscode.workspace.openTextDocument(configUri);
        vscode.window.showTextDocument(doc);
      } else if (action === 'Restart Claude Desktop') {
        vscode.window.showInformationMessage(
          'Please restart Claude Desktop for changes to take effect.',
          'OK'
        );
      }
    }

    if (errors.length > 0) {
      vscode.window.showWarningMessage(
        `Some servers could not be added: ${errors.join(', ')}`
      );
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    vscode.window.showErrorMessage(`Failed to write Claude Desktop config: ${message}`);
  }
}

/**
 * Get the Claude Desktop config file path based on platform
 */
function getClaudeDesktopConfigPath(): string | null {
  const platform = os.platform();
  const homeDir = os.homedir();

  switch (platform) {
    case 'darwin': // macOS
      return path.join(homeDir, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json');
    
    case 'win32': // Windows
      return path.join(homeDir, 'AppData', 'Roaming', 'Claude', 'claude_desktop_config.json');
    
    case 'linux':
      return path.join(homeDir, '.config', 'Claude', 'claude_desktop_config.json');
    
    default:
      return null;
  }
}

/**
 * Read a file as text, or undefined when it does not exist.
 */
async function readIfExists(uri: vscode.Uri): Promise<string | undefined> {
  try {
    return Buffer.from(await vscode.workspace.fs.readFile(uri)).toString('utf-8');
  } catch (error) {
    if (error instanceof vscode.FileSystemError && error.code === 'FileNotFound') {
      return undefined;
    }
    throw error;
  }
}

/**
 * Open Claude Desktop config in editor
 */
export async function openClaudeDesktopConfig(): Promise<void> {
  const configPath = getClaudeDesktopConfigPath();
  if (!configPath) {
    vscode.window.showErrorMessage('Could not determine Claude Desktop config location.');
    return;
  }

  try {
    const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(configPath));
    vscode.window.showTextDocument(doc);
  } catch {
    // Config doesn't exist, create it
    const create = await vscode.window.showInformationMessage(
      'Claude Desktop config file does not exist. Create it?',
      'Create',
      'Cancel'
    );

    if (create === 'Create') {
      const configDir = path.dirname(configPath);
      await vscode.workspace.fs.createDirectory(vscode.Uri.file(configDir));
      await vscode.workspace.fs.writeFile(
        vscode.Uri.file(configPath),
        Buffer.from(JSON.stringify({ mcpServers: {} }, null, 2), 'utf-8')
      );

      const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(configPath));
      vscode.window.showTextDocument(doc);
    }
  }
}
