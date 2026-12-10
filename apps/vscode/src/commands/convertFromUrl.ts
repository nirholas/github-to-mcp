/**
 * @fileoverview Command to convert a GitHub repository from URL input
 * @copyright Copyright (c) 2024-2026 nirholas
 * @license MIT
 */

import * as vscode from 'vscode';
import { StorageService, ConversionResult } from '../utils/storage';
import { HistoryProvider } from '../views/historyProvider';
import { showResultsPanel } from '../views/resultsPanel';
import { convertRepo, parseRepoName } from '../utils/convert-repo';

/**
 * Prompt user for GitHub URL and convert to MCP server
 */
export async function convertFromUrlCommand(
  storage: StorageService,
  historyProvider: HistoryProvider,
  extensionUri: vscode.Uri
): Promise<ConversionResult | undefined> {
  // Get URL from user input
  const url = await vscode.window.showInputBox({
    prompt: 'Enter GitHub repository URL',
    placeHolder: 'https://github.com/owner/repo',
    ignoreFocusOut: true,
    validateInput: (value) => {
      if (!value) {
        return 'URL is required';
      }
      if (!value.match(/^https?:\/\/github\.com\/[\w-]+\/[\w.-]+/)) {
        return 'Invalid GitHub URL format. Expected: https://github.com/owner/repo';
      }
      return null;
    }
  });

  if (!url) {
    return undefined;
  }

  return performConversion(url, storage, historyProvider, extensionUri);
}

/**
 * Convert a repository, keep the result in history and show it. Progress comes from the
 * generator's own events; the notification has no percentage until the generator reports one.
 * Returns undefined when the conversion failed or was cancelled.
 */
export async function performConversion(
  url: string,
  storage: StorageService,
  historyProvider: HistoryProvider,
  extensionUri: vscode.Uri
): Promise<ConversionResult | undefined> {
  const repoName = parseRepoName(url);
  if (!repoName) {
    vscode.window.showErrorMessage('Failed to convert repository: not a GitHub repository URL.');
    return undefined;
  }

  const githubToken =
    vscode.workspace.getConfiguration('github-to-mcp').get<string>('githubToken') ||
    process.env.GITHUB_TOKEN;

  return vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: `Converting ${repoName}`,
      cancellable: true
    },
    async (progress, token) => {
      const abort = new AbortController();
      token.onCancellationRequested(() => abort.abort());
      let reported = 0;

      try {
        const conversionResult = await convertRepo(url, {
          githubToken,
          signal: abort.signal,
          onProgress: ({ message, percent }) => {
            const increment = percent !== undefined && percent > reported ? percent - reported : undefined;
            if (percent !== undefined) {
              reported = Math.max(reported, percent);
            }
            progress.report({ message, increment });
          }
        });

        storage.addToHistory(conversionResult);
        historyProvider.refresh();
        showResultsPanel(conversionResult, extensionUri);

        vscode.window.showInformationMessage(
          `Converted ${repoName}: ${conversionResult.toolCount} tools found.`,
          'Export Server Files',
          'Copy Config'
        ).then((selection) => {
          if (selection === 'Export Server Files') {
            vscode.commands.executeCommand('github-to-mcp.exportServer', conversionResult);
          } else if (selection === 'Copy Config') {
            vscode.commands.executeCommand('github-to-mcp.copyConfig', conversionResult);
          }
        });

        return conversionResult;
      } catch (error) {
        if (abort.signal.aborted) {
          return undefined;
        }
        const message = error instanceof Error ? error.message : 'Unknown error';
        const rateLimited = /rate limit/i.test(message);
        vscode.window
          .showErrorMessage(
            `Failed to convert repository: ${message}`,
            ...(rateLimited ? ['Set GitHub Token'] : [])
          )
          .then((selection) => {
            if (selection === 'Set GitHub Token') {
              vscode.commands.executeCommand('workbench.action.openSettings', 'github-to-mcp.githubToken');
            }
          });
        return undefined;
      }
    }
  );
}
