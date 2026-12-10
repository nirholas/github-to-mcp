/**
 * @fileoverview Command to pick one of a short built-in list of well-known repositories to convert
 * @copyright Copyright (c) 2024-2026 nirholas
 * @license MIT
 */

import * as vscode from 'vscode';
import { StorageService } from '../utils/storage';
import { HistoryProvider } from '../views/historyProvider';
import { performConversion } from './convertFromUrl';

interface ExampleRepo {
  name: string;
  description: string;
  repoUrl: string;
  category: string;
  stars?: number;
  author?: string;
}

// Well-known repositories to try the converter on. This is a fixed list shipped with the
// extension, not a registry of MCP servers: each entry becomes an MCP server only when converted.
const EXAMPLE_REPOS: ExampleRepo[] = [
  {
    name: 'Anthropic Claude Code',
    description: 'AI coding assistant from Anthropic',
    repoUrl: 'https://github.com/anthropics/claude-code',
    category: 'AI Tools',
    author: 'Anthropic'
  },
  {
    name: 'Langchain',
    description: 'Build applications with LLMs through composability',
    repoUrl: 'https://github.com/langchain-ai/langchain',
    category: 'AI Framework',
    author: 'LangChain'
  },
  {
    name: 'OpenAI Node',
    description: 'Official Node.js library for OpenAI API',
    repoUrl: 'https://github.com/openai/openai-node',
    category: 'AI SDK',
    author: 'OpenAI'
  },
  {
    name: 'Vercel AI SDK',
    description: 'Build AI-powered apps with React, Svelte, Vue',
    repoUrl: 'https://github.com/vercel/ai',
    category: 'AI SDK',
    author: 'Vercel'
  },
  {
    name: 'Hugging Face Transformers',
    description: 'State-of-the-art ML for PyTorch, TensorFlow, JAX',
    repoUrl: 'https://github.com/huggingface/transformers',
    category: 'ML Framework',
    author: 'Hugging Face'
  },
  {
    name: 'FastAPI',
    description: 'Modern, fast web framework for building APIs',
    repoUrl: 'https://github.com/tiangolo/fastapi',
    category: 'Web Framework',
    author: 'Sebastián Ramírez'
  },
  {
    name: 'Prisma',
    description: 'Next-generation ORM for Node.js and TypeScript',
    repoUrl: 'https://github.com/prisma/prisma',
    category: 'Database',
    author: 'Prisma'
  },
  {
    name: 'tRPC',
    description: 'End-to-end typesafe APIs made easy',
    repoUrl: 'https://github.com/trpc/trpc',
    category: 'API Framework',
    author: 'tRPC'
  },
  {
    name: 'Stripe Node',
    description: 'Node.js library for Stripe API',
    repoUrl: 'https://github.com/stripe/stripe-node',
    category: 'Payment',
    author: 'Stripe'
  },
  {
    name: 'Supabase',
    description: 'Open source Firebase alternative',
    repoUrl: 'https://github.com/supabase/supabase',
    category: 'Database',
    author: 'Supabase'
  }
];

/**
 * Pick an example repository and convert it
 */
export async function browseRegistryCommand(
  storage: StorageService,
  historyProvider: HistoryProvider,
  extensionUri: vscode.Uri
): Promise<void> {
  // Group servers by category
  const categories = [...new Set(EXAMPLE_REPOS.map(s => s.category))];

  // First, let user pick a category or view all
  const categorySelection = await vscode.window.showQuickPick(
    [
      { label: '$(list-flat) All Repositories', value: 'all' },
      { label: '$(search) Search by Name', value: 'search' },
      { label: '', kind: vscode.QuickPickItemKind.Separator },
      ...categories.map(cat => ({
        label: `$(folder) ${cat}`,
        value: cat
      }))
    ],
    {
      placeHolder: 'Select a category or search',
      title: 'Example Repositories'
    }
  );

  if (!categorySelection) {
    return;
  }

  let serversToShow: ExampleRepo[];

  // Type guard - separator items don't have value property
  const selection = categorySelection as { label: string; value?: string };
  const selectionValue = selection.value;

  if (selectionValue === 'search') {
    // Search mode
    const searchQuery = await vscode.window.showInputBox({
      prompt: 'Search the example repositories',
      placeHolder: 'Enter search term...'
    });

    if (!searchQuery) {
      return;
    }

    const query = searchQuery.toLowerCase();
    serversToShow = EXAMPLE_REPOS.filter(
      s => s.name.toLowerCase().includes(query) ||
           s.description.toLowerCase().includes(query) ||
           s.author?.toLowerCase().includes(query)
    );

    if (serversToShow.length === 0) {
      vscode.window.showInformationMessage(`No example repositories match "${searchQuery}"`);
      return;
    }
  } else if (selectionValue === 'all') {
    serversToShow = EXAMPLE_REPOS;
  } else {
    serversToShow = EXAMPLE_REPOS.filter(s => s.category === selectionValue);
  }

  // Show servers in the selected category
  const serverItems: vscode.QuickPickItem[] = serversToShow.map(server => ({
    label: `$(github) ${server.name}`,
    description: server.author || '',
    detail: server.description,
    server: server
  } as vscode.QuickPickItem & { server: ExampleRepo }));

  const selectedServer = await vscode.window.showQuickPick(serverItems, {
    placeHolder: 'Select a repository to convert',
    title: 'Example Repositories',
    matchOnDescription: true,
    matchOnDetail: true
  }) as (vscode.QuickPickItem & { server: ExampleRepo }) | undefined;

  if (!selectedServer) {
    return;
  }

  // Show server details and confirm
  const action = await vscode.window.showInformationMessage(
    `Convert ${selectedServer.server.name} to an MCP server?`,
    { modal: true, detail: `${selectedServer.server.description}\n\nRepository: ${selectedServer.server.repoUrl}` },
    'Convert',
    'Open in Browser',
    'Cancel'
  );

  if (action === 'Convert') {
    await performConversion(selectedServer.server.repoUrl, storage, historyProvider, extensionUri);
  } else if (action === 'Open in Browser') {
    vscode.env.openExternal(vscode.Uri.parse(selectedServer.server.repoUrl));
  }
}
