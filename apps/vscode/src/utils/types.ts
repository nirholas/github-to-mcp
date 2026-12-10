/**
 * @fileoverview Types shared by the extension. Nothing here imports `vscode`, so the
 * logic built on them can be unit-tested outside an Extension Host.
 * @copyright Copyright (c) 2024-2026 nirholas
 * @license MIT
 */

/** The languages the extension writes servers in. The CLI and library also write Go. */
export type ServerRuntime = 'typescript' | 'python';

/** The files of one generated server, by file name, exactly as the core generator renders them. */
export type ServerFileSet = Record<string, string>;

/** A tool as shown in the views: its name, description and JSON Schema for its arguments. */
export interface ConversionTool {
  name: string;
  description: string;
  parameters?: {
    type?: string;
    properties?: Record<string, { type?: string; description?: string; enum?: string[]; default?: unknown }>;
    required?: string[];
  };
}

export interface ConversionResult {
  id: string;
  repoUrl: string;
  repoName: string;
  toolCount: number;
  timestamp: string;
  classification?: {
    type: string;
    confidence: number;
    indicators: string[];
  };
  /**
   * Server source from versions that stored only `index.ts`. New conversions keep the whole
   * file set in `files` and leave this empty. Read it through `getServerCode`.
   */
  code?: string;
  tools?: ConversionTool[];
  /** The server files the core generator wrote for each language. Absent in old history entries. */
  files?: Partial<Record<ServerRuntime, ServerFileSet>>;
  /** Folder the server was last exported to, so copied configs can point at it. */
  exportDir?: string;
}
