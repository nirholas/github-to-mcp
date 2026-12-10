/**
 * @fileoverview Type definitions and interfaces
 * @copyright Copyright (c) 2024-2026 nirholas
 * @license MIT
 */

/**
 * Types for GitHub to MCP Generator
 */

export type SourceType = 'readme' | 'openapi' | 'graphql' | 'grpc' | 'code' | 'mcp-introspect' | 'tests' | 'docs' | 'examples' | 'universal';

export type NamingStyle = 'camelCase' | 'snake_case' | 'kebab-case' | 'PascalCase';

export type OutputLanguage = 'typescript' | 'python' | 'go';

/**
 * Classification of repository type
 */
export type RepoType = 
  | 'api-sdk'      // API client/SDK with extractable endpoints
  | 'mcp-server'   // Already an MCP server
  | 'cli-tool'     // Command-line tool
  | 'library'      // Code library/package
  | 'documentation' // Docs, tutorials, guides
  | 'data'         // Datasets, configs
  | 'unknown';     // Fallback

export interface RepoClassification {
  type: RepoType;
  confidence: number; // 0-1
  indicators: string[];
}

export interface GithubToMcpOptions {
  // Sources to extract from
  sources?: SourceType[];

  // Follow documentation links
  followDocs?: boolean;
  depth?: number;

  // Include code examples
  includeExamples?: boolean;

  // Generate tests
  generateTests?: boolean;

  // Output format
  outputFormat?: 'typescript' | 'javascript';
  
  // Output language (typescript or python)
  outputLanguage?: OutputLanguage;

  // Naming convention
  naming?: {
    prefix?: string;
    suffix?: string;
    style?: NamingStyle;
  };

  // Authentication
  githubToken?: string;

  // Caching
  cache?: boolean;
  cacheDir?: string;
  cacheTTL?: {
    metadata?: number;  // TTL for repo metadata in seconds (default: 3600)
    files?: number;     // TTL for file contents in seconds (default: 900)
  };

  // Rate limiting
  rateLimit?: {
    maxRequests: number;
    perSeconds: number;
  };

  // Output directory
  outputDir?: string;

  // Verbose logging
  verbose?: boolean;
}

/**
 * Confidence factors for tool extraction
 */
export interface ConfidenceFactors {
  documentation: number; // 0-1: completeness of description, params, returns
  types: number;         // 0-1: type information availability
  examples: number;      // 0-1: presence of examples
  source: number;        // 0-1: reliability of source (README vs code comments)
}

/**
 * An HTTP operation described by an OpenAPI document, in the form the generators
 * need to emit a handler for it.
 */
export interface HttpCall {
  method: string;
  /** Path template, for example `/pets/{petId}` */
  path: string;
  /** Absolute base URL from the document's `servers`, when it declares one */
  baseUrl?: string;
  /** Arguments sent in the path, query string or headers, under their name in the document */
  parameters: Array<{ name: string; in: 'path' | 'query' | 'header' }>;
  /** Headers sent on every call, for example a fixed `Accept` or `X-API-Version` */
  headers?: Record<string, string>;
  /**
   * Request body, sent as JSON, a URL-encoded form or a multipart form according to `contentType`.
   * With `fields`, those arguments form the body; without, the argument `body` is the body.
   * `fileFields` are multipart fields sent as file uploads.
   */
  body?: { contentType: string; fields?: string[]; fileFields?: string[] };
  /** Credential the operation needs, read from the environment variable `env` */
  auth?: { kind: 'bearer' | 'basic' | 'header' | 'query' | 'cookie'; name?: string; env: string; /** Text placed before the secret in a `header` value, for example `Token ` */ prefix?: string };
}

/**
 * A GraphQL operation sent as one POST: the document, the arguments that become variables,
 * and the endpoint when the repository states one.
 */
export interface GraphQLCall {
  operation: 'query' | 'mutation';
  /** The complete document, with a variable definition per argument and a selection set built from the return type */
  query: string;
  /** Argument names sent as variables */
  variables: string[];
  /** Endpoint the repository states (a config file, the schema's comments or the README). `GRAPHQL_ENDPOINT` overrides it at call time. */
  endpoint?: string;
}

export interface ExtractedTool {
  name: string;
  description: string;
  inputSchema: any;
  implementation?: string;
  /** Name of the function in `implementation` that the generated server dispatches to. Defaults to `name`. */
  handler?: string;
  /** For tools that wrap an HTTP operation: how the arguments become the request. */
  http?: HttpCall;
  /** For tools that wrap a GraphQL operation: the document and variables sent to the endpoint. */
  graphql?: GraphQLCall;
  /** Set when the generator found the tool but could not build anything that runs it; shown next to the skipped tool */
  unavailable?: string;
  examples?: string[];
  source: {
    type: SourceType;
    file: string;
    line?: number;
  };
  confidence?: number;           // 0-1 overall confidence score
  confidenceFactors?: ConfidenceFactors;
}

export interface SourceBreakdown {
  type: SourceType;
  count: number;
  files: string[];
}

/**
 * A tool the generator found but did not register, because the generated server has nothing
 * it could run for it
 */
export interface SkippedTool {
  name: string;
  source: SourceType;
  /** Always a short, fixed phrase suitable for a summary line */
  reason: string;
  /** What the source did and did not give the generator, to help the user act on it */
  detail: string;
}

export interface GenerationResult {
  repo: string;
  name: string;
  /** The tools the generated server registers. Every one has a handler that can run. */
  tools: ExtractedTool[];
  /** Tools that were found but not registered, with the reason */
  skipped: SkippedTool[];
  sources: SourceBreakdown[];
  classification: RepoClassification;
  metadata: {
    stars: number;
    language: string;
    license?: string;
    description?: string;
  };
  
  // Methods
  generate(): string;
  generatePython?(): string;
  /**
   * The server files `save` writes, by file name, for the given language (default: the
   * language the generator was configured with). Nothing is written to disk.
   */
  files?(language?: OutputLanguage): Record<string, string>;
  save(outputDir: string): Promise<void>;
}

export interface RepoMetadata {
  owner: string;
  repo: string;
  branch?: string;
  path?: string;
}

export interface FileContent {
  path: string;
  content: string;
  type: 'file' | 'dir';
  sha: string;
}

export interface ApiSpec {
  type: 'openapi' | 'swagger' | 'postman' | 'graphql';
  version: string;
  spec: any;
  path: string;
}

export interface GraphQLSchema {
  queries: GraphQLOperation[];
  mutations: GraphQLOperation[];
  subscriptions: GraphQLOperation[];
  types: Record<string, GraphQLType>;
}

export interface GraphQLOperation {
  name: string;
  description?: string;
  args: GraphQLArg[];
  returnType: string;
  /** The schema file the operation was declared in */
  file?: string;
}

export interface GraphQLArg {
  name: string;
  /** The named type with its list and non-null markers removed, for example `ID` for `[ID!]!` */
  type: string;
  /** The type exactly as the schema declares it, for example `[ID!]!`; what a variable definition needs */
  declaredType: string;
  /** True when a value must be supplied: the declared type is non-null and has no default */
  required: boolean;
  description?: string;
}

export interface GraphQLField {
  name: string;
  /** The type exactly as declared, for example `[Post!]!` */
  type: string;
  description?: string;
  /** Arguments of the field; a field with a required one cannot be selected without a value for it */
  args?: GraphQLArg[];
  /** For an input field: it declares a default, so a value need not be supplied */
  hasDefault?: boolean;
}

export interface GraphQLType {
  name: string;
  kind: 'object' | 'interface' | 'union' | 'enum' | 'scalar' | 'input';
  fields?: GraphQLField[];
  values?: string[];
  /** For a union: the object types it can resolve to */
  members?: string[];
}

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, any>;
    required: string[];
  };
}

export interface CodeExample {
  code: string;
  language: string;
  description?: string;
  file: string;
  line: number;
}

export interface DocumentationLink {
  url: string;
  title?: string;
  source: string;
}

export interface SdkMethod {
  name: string;
  parameters: Array<{
    name: string;
    type: string;
    required: boolean;
    description?: string;
  }>;
  returnType: string;
  description?: string;
  file: string;
  line: number;
}

/**
 * Monorepo detection types
 */
export type MonorepoType = 
  | 'lerna'           // lerna.json
  | 'nx'              // nx.json
  | 'turborepo'       // turbo.json
  | 'pnpm'            // pnpm-workspace.yaml
  | 'yarn'            // workspaces in package.json
  | 'npm'             // workspaces in package.json
  | 'custom'          // packages/*, apps/*, libs/*
  | 'none';           // Not a monorepo

export interface MonorepoInfo {
  type: MonorepoType;
  packages: MonorepoPackage[];
  rootPath: string;
}

export interface MonorepoPackage {
  name: string;
  path: string;
  language?: string;
}

/**
 * Cache entry for GitHub API responses
 */
export interface CacheEntry<T> {
  data: T;
  timestamp: number;
  ttl: number;
  etag?: string;
}

/**
 * Cache adapter interface for pluggable storage
 */
export interface CacheAdapter {
  get<T>(key: string): Promise<CacheEntry<T> | null>;
  set<T>(key: string, entry: CacheEntry<T>): Promise<void>;
  delete(key: string): Promise<void>;
  clear(): Promise<void>;
}

/**
 * Parsed documentation from various languages
 */
export interface ParsedDocumentation {
  description?: string;
  params: Array<{
    name: string;
    type?: string;
    description?: string;
    required?: boolean;
    defaultValue?: any;
  }>;
  returns?: {
    type?: string;
    description?: string;
  };
  examples?: string[];
  throws?: string[];
  deprecated?: boolean;
  since?: string;
}
