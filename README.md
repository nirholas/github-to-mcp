<p align="center">  
  <img src="apps/web/public/logo.svg" alt="GitHub to MCP" width="120" height="120" />  
</p>

<h1 align="center">GitHub to MCP</h1>

<p align="center">
  <strong>Convert any GitHub repository into an MCP server in seconds</strong>
</p>

<p align="center">
  Give Claude, ChatGPT, Cursor, Windsurf, Cline, and any AI assistant instant access to any codebase.
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-All%20rights%20reserved-lightgrey.svg" alt="License: all rights reserved" /></a>
  <a href="https://www.npmjs.com/package/@nirholas/github-to-mcp"><img src="https://img.shields.io/npm/v/@nirholas/github-to-mcp.svg" alt="npm version" /></a>
  <a href="https://github.com/nirholas/github-to-mcp/stargazers"><img src="https://img.shields.io/github/stars/nirholas/github-to-mcp.svg?style=social" alt="GitHub Stars" /></a>
</p>

<p align="center">
  <a href="https://github-to-mcp.modelcontextprotocol.name">🌐 Web App</a> •
  <a href="#-quick-start">🚀 Quick Start</a> •
  <a href="#-features">✨ Features</a> •
  <a href="https://github-to-mcp-docs.modelcontextprotocol.name">📖 Docs</a>
</p>

---

**GitHub to MCP** is a code generator that turns any GitHub repository or OpenAPI spec into a working Model Context Protocol (MCP) server, extracting tools from OpenAPI and GraphQL specs, source code and READMEs, and emitting a runnable TypeScript, Python or Go server. Run it from the [web app](https://github-to-mcp.modelcontextprotocol.name), the `github-to-mcp` CLI, the library, or as an MCP server inside your AI assistant:

```bash
npx -y @nirholas/github-to-mcp https://github.com/stripe/stripe-node   # CLI: writes ./mcp-tools
npx -y @nirholas/github-to-mcp-server                                   # MCP server for Claude, Cursor and others
```

---

## 📋 Table of Contents

- [Introduction](#-introduction)
- [What is MCP](#-what-is-mcp)
- [Quick Start](#-quick-start)
- [Features](#-features)
- [Installation](#-installation)
- [Usage](#-usage)
- [How It Works](#-how-it-works)
- [Generated Tools](#-generated-tools)
- [Configuration](#%EF%B8%8F-configuration)
- [Integrating with AI Assistants](#-integrating-with-ai-assistants)
- [Interactive Playground](#-interactive-playground)
- [Project Structure](#-project-structure)
- [Development](#-development)
- [Architecture Overview](#-architecture-overview)
- [Supported Input Formats](#-supported-input-formats)
- [Output Formats](#-output-formats)
- [Limitations](#%EF%B8%8F-limitations)
- [Troubleshooting](#-troubleshooting)
- [Contributing](#-contributing)
- [FAQ](#-faq)
- [License](#-license)

---

## 📖 Introduction

GitHub to MCP bridges the gap between code repositories and AI assistants. Instead of manually describing APIs or copying code snippets into chat windows, this tool generates a standardized interface that allows AI systems to programmatically explore, read, and interact with any GitHub repository.

The generated MCP servers provide tools that AI assistants can invoke to read files, search code, list directory structures, and call API endpoints discovered within the repository. This enables AI assistants to have deep, structured access to codebases without requiring manual context management.

```
┌─────────────────────────────────────────────────────────────┐
│                     GitHub Repository                       │
└─────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────┐
│  1. Fetch & Classify  →  Detect repo type (API/CLI/Lib)     │
│  2. Extract Tools     →  OpenAPI, GraphQL, Code, README     │
│  3. Generate Server   →  TypeScript, Python or Go server    │
│  4. Bundle Output     →  Complete package with dependencies │
└─────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────┐
│              Ready-to-use MCP Server + Config               │
└─────────────────────────────────────────────────────────────┘
```

---

## 🔌 What is MCP

The **Model Context Protocol (MCP)** is an open standard developed by Anthropic that defines how AI assistants communicate with external tools and data sources. MCP servers expose "tools" that AI models can invoke, along with "resources" that provide context and "prompts" that guide interactions.

When you connect an MCP server to an AI assistant like Claude Desktop, the assistant gains the ability to call the tools defined by that server. For example, a GitHub MCP server might expose tools like `read_file`, `search_code`, or `list_pull_requests`, which the AI can invoke to gather information needed to answer questions or complete tasks.

This project generates MCP servers from GitHub repositories, automatically creating tools based on the repository's contents, APIs, and documentation.

---

## 🚀 Quick Start

### 🌐 Web UI (Easiest)

Visit **[github-to-mcp.modelcontextprotocol.name](https://github-to-mcp.modelcontextprotocol.name)**, paste any GitHub URL, click Generate and download your MCP server.

### 💻 CLI (One Command)

```bash
npx -y @nirholas/github-to-mcp https://github.com/stripe/stripe-node
```

### 🤖 Inside your AI assistant (MCP server)

[`@nirholas/github-to-mcp-server`](packages/mcp-server/README.md) gives Claude Desktop, Claude Code, Cursor or any MCP client 14 tools (`convert_repo`, `list_extracted_tools`, `convert_openapi_to_mcp`, `generate_openapi_spec`, `export_docker` and more), 4 resources and 8 prompts:

```json
{
  "mcpServers": {
    "github-to-mcp": {
      "command": "npx",
      "args": ["-y", "@nirholas/github-to-mcp-server"],
      "env": { "GITHUB_TOKEN": "ghp_xxxx" }
    }
  }
}
```

### 📦 Programmatic (For Automation)

Install the library with `npm install @nirholas/github-to-mcp` (Node.js 22.20+):

```typescript
import { generateFromGithub } from '@nirholas/github-to-mcp';

const result = await generateFromGithub('https://github.com/stripe/stripe-node');
console.log(`Generated ${result.tools.length} tools`);
await result.save('./my-mcp-server');
```

---

## ✨ Features

<table>
<tr>
<td width="50%">

### 🔬 Repository Analysis

- Automatic repository type classification (API SDK, library, CLI tool, MCP server, documentation, data)
- Detection and parsing of OpenAPI/Swagger specifications (JSON or YAML, v2 and v3)
- GraphQL schema extraction (`.graphql` and `.gql` files) with query and mutation tools
- Source code analysis for function extraction (see [Supported Input Formats](#-supported-input-formats))
- The `@github-to-mcp/openapi-parser` package also converts AsyncAPI, gRPC, Postman, Insomnia and HAR files into tool definitions

</td>
<td width="50%">

### 🌍 Multi-Language Support

**Source files scanned for tools:**

- TypeScript and JavaScript
- Python

**Output MCP servers:**

- TypeScript (using the official MCP SDK)
- Python
- JSON (`tools.json` tool list)

</td>
</tr>
<tr>
<td width="50%">

### 🔧 Tool Extraction

- OpenAPI endpoints become callable tools with typed parameters
- GraphQL queries and mutations become tools with input validation
- Python functions decorated with `@mcp.tool` or `@server.tool` are preserved
- Code examples and "Available Tools" lists in READMEs become tools
- Existing MCP servers are introspected for their tool definitions

</td>
<td width="50%">

### ⚡ Code Generation

- A runnable MCP server (`index.ts`, `package.json` and a generated `README.md`)
- Python output (`server.py`, `requirements.txt`) and Go output (`main.go`, `go.mod`), each with a generated `README.md`
- Four universal tools in every server so any repository can be explored
- `github-to-mcp install <url>` writes the server into Claude Desktop, Cursor or Roo Code config files

</td>
</tr>
</table>

---

## 📥 Installation

### From npm

```bash
npx -y @nirholas/github-to-mcp <github-url>      # CLI, no install
npm install @nirholas/github-to-mcp               # library
npx -y @nirholas/github-to-mcp-server             # the converter as an MCP server
```

Both packages need Node.js 22.20+ or 24.5+.

### From Source

Clone the repository and install dependencies:

```bash
git clone https://github.com/nirholas/github-to-mcp.git
cd github-to-mcp
pnpm install
pnpm --filter @github-to-mcp/openapi-parser --filter @nirholas/github-to-mcp build
```

`pnpm build` builds every workspace package, including the Next.js web app, and takes longer.

### Using the Web Interface

The web application is deployed at **[github-to-mcp.modelcontextprotocol.name](https://github-to-mcp.modelcontextprotocol.name)**. Use the browser-based interface without any local installation.

---

## 📖 Usage

### 🌐 Web Interface

The web interface provides the simplest way to convert repositories:

1. Navigate to the web application
2. Enter a GitHub repository URL (e.g., `https://github.com/owner/repo`)
3. Optionally configure extraction options
4. Click "Generate" to analyze the repository
5. Review the generated tools and code
6. Download the MCP server package or copy the configuration

The web interface also has a playground that connects to an MCP server and runs its tools. On the public site it connects to servers that are already running (HTTP or SSE); starting a generated server needs the app running locally (see [Interactive Playground](#-interactive-playground)).

### 💻 Command Line Interface

Run the published CLI with `npx -y @nirholas/github-to-mcp`, or `node packages/core/dist/cli.mjs` after building locally:

```bash
# Basic usage (writes a TypeScript server to ./mcp-tools)
npx -y @nirholas/github-to-mcp https://github.com/owner/repo

# Specify output directory
npx -y @nirholas/github-to-mcp https://github.com/owner/repo --dir ./my-mcp-server

# Generate Python or Go instead of TypeScript (or json for the raw tool list)
npx -y @nirholas/github-to-mcp https://github.com/owner/repo --output python
npx -y @nirholas/github-to-mcp https://github.com/owner/repo --output go

# Include only specific extraction sources
npx -y @nirholas/github-to-mcp https://github.com/owner/repo --sources openapi,readme

# Several repositories at once, from flags or a file with one URL per line
npx -y @nirholas/github-to-mcp https://github.com/a/one https://github.com/b/two
npx -y @nirholas/github-to-mcp --file repos.txt

# Use a GitHub token for private repos or higher rate limits
GITHUB_TOKEN=ghp_xxx npx -y @nirholas/github-to-mcp https://github.com/owner/repo

# Validate a generated server file
npx -y @nirholas/github-to-mcp validate ./mcp-tools/server.ts
```

Other commands: `validate [file]` (or `--url <url>`) checks a generated server, and `install <url>` generates a server and adds it to Claude Desktop (`--claude`), Cursor (`--cursor`) or Roo Code (`--vscode`) configuration. Run `install` with `--dry-run` first to see which files it would change.

### 📦 Programmatic API

Import the generator in your own TypeScript or JavaScript code:

```typescript
import { GithubToMcpGenerator } from '@nirholas/github-to-mcp';

const generator = new GithubToMcpGenerator({
  githubToken: process.env.GITHUB_TOKEN,
  sources: ['openapi', 'readme', 'code'],
  outputLanguage: 'typescript',
});

const result = await generator.generate('https://github.com/owner/repo');

console.log(`Repository: ${result.name}`);
console.log(`Classification: ${result.classification.type}`);
console.log(`Generated ${result.tools.length} tools`);

// The generated server code as a string
console.log(result.generate());

// Write index.ts, package.json and README.md to disk
await result.save('./output-directory');
```

<details>
<summary><strong>📋 Generator Options Interface</strong></summary>

```typescript
interface GithubToMcpOptions {
  // GitHub personal access token for API authentication
  githubToken?: string;

  // Which sources to extract tools from
  // Default: ['readme', 'openapi', 'code']
  // GraphQL schemas, existing MCP servers and the four universal tools are
  // always checked or added regardless of this list.
  sources?: SourceType[];

  // Output language used by result.generate()
  // Default: 'typescript'
  outputLanguage?: 'typescript' | 'python' | 'go';

  // Follow documentation links and how deep to go
  followDocs?: boolean;
  depth?: number;
}
```

</details>

---

## ⚙️ How It Works

The conversion process follows these stages:

### 🏷️ Repository Classification

The generator first analyzes the repository to determine its type and structure:

1. Fetch repository metadata from the GitHub API
2. Download and parse the README file
3. Examine package.json, setup.py, go.mod, or other manifest files
4. Scan for API specification files (openapi.json, schema.graphql, etc.)
5. Classify the repository as one of:

| Classification  | Description                           |
| --------------- | ------------------------------------- |
| `mcp-server`    | An existing MCP server implementation |
| `api-sdk`       | A client library for an API           |
| `cli-tool`      | A command-line application            |
| `library`       | A general-purpose code library        |
| `documentation` | Primarily documentation content       |
| `data`          | Data files or datasets                |
| `unknown`       | Unclassified repository               |

Classification is a keyword heuristic over the README and the repository language, reported with a confidence score. Repositories classified as `mcp-server` are also introspected for their existing tool definitions.

### 🔍 Tool Extraction

Tools are extracted from multiple sources within the repository:

<details>
<summary><strong>📄 OpenAPI/Swagger Extraction</strong></summary>

When an OpenAPI specification is found:

1. Look for `openapi` or `swagger` files (`.json`, `.yaml`, `.yml`) in the repository root and in `api/`, `spec/`, `docs/` and `.well-known/`
2. Parse the specification (Swagger 2.0, OpenAPI 3.0 and 3.1) and extract each endpoint as a potential tool
3. Convert path parameters, query parameters, and request bodies to tool input schemas
4. Generate descriptions from operation summaries and descriptions
5. Emit a handler for each tool that makes the HTTP request: path, query and header parameters, a JSON, URL-encoded form or multipart body, the base URL from the operation's, path's or document's `servers` (override with `API_BASE_URL`) and the credential from an environment variable (for example `SHOPKEY_TOKEN` for a scheme named `shopKey`)

</details>

<details>
<summary><strong>🔷 GraphQL Extraction</strong></summary>

When GraphQL schemas are found:

1. Parse `.graphql` and `.gql` schema files (searched up to three directory levels deep) together, so an operation may return a type declared in another file. `schema { query: X }` root names, `extend type`, interfaces, unions, enums, input types and custom scalars are understood
2. Make a `graphql_<field>` tool for each Query and Mutation field. Arguments become typed variables (`query ($id: ID!, $limit: Int)`), and input types, enums and lists become JSON Schema
3. Build the selection set from the field's return type, to three levels deep: object fields that need no arguments, no type revisited on the same path, unions as `__typename` plus `... on Member { ... }`. A field that names a type the schema does not define is skipped and reported instead of sent as a guess
4. Find the endpoint the repository states: tool configuration (`.graphqlrc`, `codegen.yml`, `graphql.config.*`, `apollo.config.js`), then URLs in the schema's comments, then the README. Placeholder hosts, documentation links and `localhost` addresses are not taken over a real one
5. The generated handler POSTs the query with the arguments as `variables`. `GRAPHQL_ENDPOINT` overrides the endpoint, or supplies it when the repository states none (the call then fails with a configuration error naming the variable), and `GRAPHQL_TOKEN` is sent as a bearer token

</details>

<details>
<summary><strong>📖 README Extraction</strong></summary>

The README is analyzed for:

1. API requests shown as `curl` commands or as `fetch` and `axios` calls with a literal URL
2. Python `@mcp.tool` decorators
3. "Available Tools" style lists, and function call examples such as `client.widgets.list({ limit: 5 })`

A request becomes a tool only when the README shows the whole request: the method, a literal URL, and a body made of literal values. The tool takes the body fields, query parameters and `${id}` style path segments as its inputs, and its handler makes that request through the same code as OpenAPI tools. A token or key in a header is never copied: it is read from an environment variable (the one the example names, such as `$ACME_TOKEN` or `process.env.ACME_KEY`, otherwise `API_TOKEN`). A request that is only sketched (a URL held in a variable, a body read from a file with `-d @file`, an object with a spread) is left out.

Tool names, function calls and decorators have no request the server can make. They are not registered; the run reports them as skipped.

</details>

<details>
<summary><strong>💻 Source Code Extraction</strong></summary>

The generator scans `.ts`, `.js` and `.py` files up to two directory levels deep (skipping tests, specs, config and build output):

1. **Python**: Functions decorated with `@mcp.tool`, `@server.tool`, or `@app.tool`
2. **TypeScript/JavaScript**: Typed methods, with descriptions taken from JSDoc comments

These are found and counted, but a method in a repository's own source cannot be called from the generated server, so they are reported as skipped rather than registered.

`packages/core` also exports `GoExtractor`, `JavaExtractor` and `RustExtractor` (Gin, Echo, Chi, Fiber, Gorilla Mux, Spring, JAX-RS, Micronaut, Actix-web, Axum, Rocket). They are available to library users, but the repository scan does not pass `.go`, `.java`, `.kt` or `.rs` files to them. The tools they find (routes and exported functions) have no handler code, so a generated server could not run them. Only `.ts`, `.js` and `.py` files are scanned.

</details>

<details>
<summary><strong>🔌 MCP Server Introspection</strong></summary>

If the repository is already an MCP server:

1. Detect `server.tool()` definitions
2. Extract tool names, descriptions, and schemas

</details>

### 🏗️ Code Generation

After tools are extracted, the generator produces:

1. A main server file implementing the MCP protocol over stdio (`index.ts`, `server.py` for Python or `main.go` for Go)
2. A handler for each extracted tool, with its input schema
3. A `package.json` that depends on `@modelcontextprotocol/sdk` (TypeScript output)
4. A generated `README.md` listing the tools

A generated server registers a tool only when its handler can run: an HTTP request (from an OpenAPI document or from a request shown in the README), one of the four GitHub tools, or a GraphQL operation. Any other tool found is **skipped** and reported, and listed under "Not included" in the generated README. The CLI prints, for example:

```
Generated 6 tools from acme (11 tools found, 5 skipped: no callable implementation)
Skipped 5 (no callable implementation):
  GetWidget [readme]: The README describes GetWidget but shows no HTTP request (a curl command, or fetch or axios with a URL) to make for it.
```

In the library, `GenerationResult.skipped` holds the same list (`name`, `source`, `reason`, `detail`).

Review generated code before running it. Tools extracted from OpenAPI specs, READMEs and source code are inferred, so check them against the repository.

---

## 🛠️ Generated Tools

### 🌐 Universal Tools

Every generated MCP server includes these baseline tools for repository exploration:

| Tool          | Description                                | Parameters                            |
| ------------- | ------------------------------------------ | ------------------------------------- |
| `get_readme`  | Retrieve the repository's README content   | None                                  |
| `list_files`  | List files and directories at a given path | `path` (optional, defaults to root)   |
| `read_file`   | Read the contents of a specific file       | `path` (required)                     |
| `search_code` | Search for patterns across the repository  | `query` (required), `path` (optional) |

These tools ensure that even if no APIs or functions are detected, the AI assistant can still explore and understand the repository.

### 🔧 Extracted Tools

Additional tools are generated based on repository contents:

#### From OpenAPI Specifications

Each API endpoint becomes a tool (names and parameters shown are illustrative):

```
POST /users      →  create_user(name: string, email: string)
GET /users/{id}  →  get_user(id: string)
PUT /users/{id}  →  update_user(id: string, name?: string, email?: string)
DELETE /users/{id} →  delete_user(id: string)
GET /users       →  list_users(page?: number, limit?: number)
```

#### From GraphQL Schemas

Queries and mutations become tools named `graphql_<field>`, and each call sends a real query:

```graphql
type Query {
  user(id: ID!): User         →  graphql_user(id: string)
  users(first: Int): [User]   →  graphql_users(first?: number)
}

type Mutation {
  createUser(input: CreateUserInput!): User  →  graphql_createUser(input: object)
}
```

`graphql_user` sends `query ($id: ID!) { user(id: $id) { id name ... } }` with `{"id": "7"}` as the variables.

#### From Python Code

```python
@server.tool()
async def analyze_sentiment(text: str) -> str:
    """Analyze the sentiment of the given text."""
    # Implementation
```

Becomes: `analyze_sentiment(text: string)` → "Analyze the sentiment of the given text."

#### From README Examples

Requests shown in READMEs (`curl`, `fetch` and `axios` with a literal URL) become tools whose handlers make that request. The README extractor also reads fenced JavaScript/TypeScript examples, Python `@mcp.tool` decorators and "Available Tools" style lists, but those name something to call without showing a request, so they are skipped and reported rather than registered.

---

## ⚙️ Configuration

### 🔐 Environment Variables

| Variable       | Description                                 | Required             |
| -------------- | ------------------------------------------- | -------------------- |
| `GITHUB_TOKEN` | GitHub personal access token for API access | No (but recommended) |

The CLI also accepts the token as `--token`, and the library as the `githubToken` option. Generated servers read `GITHUB_TOKEN` at runtime.

Generated servers that call GraphQL read two more variables when a tool is called: `GRAPHQL_ENDPOINT` (the URL that accepts queries; overrides the one the repository states, and is required when it states none) and `GRAPHQL_TOKEN` (sent as `Authorization: Bearer`).

#### GitHub Token

Without a token, GitHub API requests are limited to **60 per hour**. With a token, the limit increases to **5,000 per hour**. For private repositories, a token with appropriate access is required.

Create a token at: https://github.com/settings/tokens

**Scopes:** a fine-grained token with read access to repository contents, or a classic token with `repo` (private repositories) or `public_repo` (public only). GitHub requires a token for code search, so the generated `search_code` tool only works when `GITHUB_TOKEN` is set.

### 🎛️ Generator Options

When using the programmatic API, you can configure:

```typescript
const generator = new GithubToMcpGenerator({
  // Authentication
  githubToken: process.env.GITHUB_TOKEN,

  // Extraction sources to enable (default: readme, openapi, code)
  sources: ['openapi', 'readme', 'code'],

  // Output configuration
  outputLanguage: 'typescript', // or 'python'

  // Caching of GitHub responses
  cache: true,
});
```

---

## 🤖 Integrating with AI Assistants

### <img src="https://claude.ai/favicon.ico" width="16" height="16" /> Claude Desktop

Add the generated server to your Claude Desktop configuration:

| Platform    | Config Path                                                       |
| ----------- | ----------------------------------------------------------------- |
| **macOS**   | `~/Library/Application Support/Claude/claude_desktop_config.json` |
| **Windows** | `%APPDATA%\Claude\claude_desktop_config.json`                     |

```json
{
  "mcpServers": {
    "my-repo": {
      "command": "node",
      "args": ["/absolute/path/to/mcp-tools/my-repo/index.ts"],
      "env": {
        "GITHUB_TOKEN": "ghp_xxxx"
      }
    }
  }
}
```

Run `npm install` once in the generated directory first. Node 22.18 or newer runs the generated TypeScript file directly. Python output is a `server.py` file: use `"command": "python"` and install the packages in `requirements.txt`. Go output is a module: run `go mod tidy && go build` in it and point `"command"` at the binary.

> ⚠️ Restart Claude Desktop after modifying the configuration.

### <img src="https://cursor.sh/favicon.ico" width="16" height="16" /> Cursor

Add the server to `~/.cursor/mcp.json` (global) or `.cursor/mcp.json` in a project:

```json
{
  "mcpServers": {
    "my-repo": {
      "command": "node",
      "args": ["/absolute/path/to/mcp-tools/my-repo/index.ts"]
    }
  }
}
```

### 💻 VS Code

Add the server to `.vscode/mcp.json` in your workspace (or run **MCP: Add Server**). VS Code uses a `servers` key:

```json
{
  "servers": {
    "my-repo": {
      "type": "stdio",
      "command": "node",
      "args": ["/absolute/path/to/mcp-tools/my-repo/index.ts"]
    }
  }
}
```

### 🔌 Other MCP Clients

Any MCP-compatible client can use the generated servers. The server communicates over stdio by default, accepting JSON-RPC messages on stdin and responding on stdout.

To run manually:

```bash
cd mcp-tools/my-repo
npm install
npm start
```

The server will wait for MCP protocol messages on stdin.

---

## 🎮 Interactive Playground

The web application includes an interactive playground for testing generated tools:

1. After generating tools from a repository, click **"Open in Playground"**
2. Select a tool from the list
3. Fill in the required parameters
4. Click **"Execute"** to run the tool
5. View the JSON response

The playground runs a tool by calling it on a real MCP server and shows the server's actual reply or error. It has no sample tools and no canned results. Starting a process (a stdio server, or the generated code of a conversion) is allowed only where the host opts in: when you run the app yourself with `pnpm dev`, or when the operator sets `PLAYGROUND_ALLOW_LOCAL_EXECUTION=true`. On the public site it is off, and the playground says so and shows how to run the server yourself (download the zip, then `npm install` and `node index.ts`). **Playground v2** (`/playground/v2`) connects to any public HTTP or SSE MCP server URL, with tabs for tools, resources and prompts.

### 🔗 Sharing Playground Sessions

You can share your generated tools with others:

| Parameter        | Description                           |
| ---------------- | ------------------------------------- |
| `?code=<base64>` | Base64-encoded TypeScript server code |
| `?gist=<id>`     | GitHub Gist ID containing server code |
| `?name=<name>`   | Display name for the server           |

**Example:**

```
https://github-to-mcp.modelcontextprotocol.name/playground?gist=abc123&name=My%20API
```

---

## 📁 Project Structure

```
github-to-mcp/
├── 📂 apps/
│   ├── 📂 web/                    # Next.js web application
│   │   ├── 📂 app/                # Next.js App Router pages
│   │   │   ├── 📂 api/            # API routes for conversion
│   │   │   ├── 📂 convert/        # Conversion page
│   │   │   └── 📂 playground/     # Interactive playground
│   │   ├── 📂 components/         # React components
│   │   ├── 📂 hooks/              # Custom React hooks
│   │   ├── 📂 lib/                # Utility functions
│   │   └── 📂 types/              # TypeScript type definitions
│   └── 📂 vscode/                 # VS Code extension
│
├── 📂 packages/
│   ├── 📂 core/                   # Main conversion engine
│   │   └── 📂 src/
│   │       ├── index.ts           # GithubToMcpGenerator class
│   │       ├── cli.ts             # github-to-mcp command
│   │       ├── github-client.ts   # GitHub API client
│   │       ├── readme-extractor.ts    # README parsing
│   │       ├── code-extractor.ts      # Source code analysis
│   │       ├── graphql-extractor.ts   # GraphQL schema parsing
│   │       ├── mcp-introspector.ts    # Existing MCP server detection
│   │       ├── python-generator.ts    # Python output generation
│   │       ├── go-generator.ts        # Go output generation (runtimes in go-handlers.ts)
│   │       ├── extractors/            # Go, Java and Rust extractors
│   │       └── types.ts               # Type definitions
│   │
│   ├── 📂 openapi-parser/         # Spec parser (OpenAPI, AsyncAPI, GraphQL, gRPC, Postman, Insomnia, HAR)
│   │   └── 📂 src/
│   │       ├── parser.ts          # OpenAPI parsing logic
│   │       ├── analyzer.ts        # Endpoint analysis
│   │       ├── transformer.ts     # Schema transformation
│   │       └── generator.ts       # Tool generation
│   │
│   ├── 📂 mcp-server/             # Stdio MCP server that exposes the converter (14 tools)
│   │   └── 📂 src/
│   │       ├── index.ts           # Server and tool definitions
│   │       └── tools/             # Docker export, OpenAPI generation, streaming, monitoring
│   │
│   └── 📂 registry/               # Registry of pre-converted servers
│       └── 📂 src/
│           └── index.ts           # Registry operations
│
├── 📂 mkdocs/                     # Documentation site (MkDocs)
│   ├── 📂 docs/                   # Markdown documentation
│   └── mkdocs.yml                 # MkDocs configuration
│
├── 📂 tests/                      # Integration tests
│   ├── 📂 fixtures/               # Test fixtures
│   │   ├── 📂 express-app/        # Express.js test app
│   │   ├── 📂 fastapi-app/        # FastAPI test app
│   │   ├── 📂 nextjs-app/         # Next.js test app
│   │   ├── 📂 graphql/            # GraphQL test schemas
│   │   └── 📂 openapi/            # OpenAPI test specs
│   └── 📂 integration/            # Integration test files
│
├── package.json                   # Root package configuration
├── pnpm-workspace.yaml            # pnpm workspace configuration
├── tsconfig.json                  # TypeScript configuration
└── vitest.config.ts               # Test configuration
```

---

## 🔨 Development

### Prerequisites

| Requirement | Version         |
| ----------- | --------------- |
| Node.js     | 22.20+ or 24.5+ |
| pnpm        | 10.x or later   |
| Git         | 2.x or later    |

### Local Setup

```bash
# Clone the repository
git clone https://github.com/nirholas/github-to-mcp.git
cd github-to-mcp

# Install dependencies
pnpm install

# Build the packages the web app and CLI depend on
pnpm --filter @github-to-mcp/openapi-parser --filter @nirholas/github-to-mcp build

# Start the development server
pnpm dev
```

The web application will be available at `http://localhost:3000`.

### Building

```bash
# Build all packages
pnpm build

# Build specific package
pnpm --filter @nirholas/github-to-mcp build
pnpm --filter @github-to-mcp/openapi-parser build
pnpm --filter @github-to-mcp/web build
```

### Testing

```bash
# Run all tests
pnpm test

# Run tests in watch mode
pnpm test:watch

# Run tests with coverage
pnpm test:coverage

# Run specific test file
pnpm test tests/integration/openapi-conversion.test.ts
```

### Code Quality

```bash
# Run linting
pnpm lint

# Type checking
pnpm typecheck
```

---

## 🏗️ Architecture Overview

The system follows a pipeline architecture:

```
Input (GitHub URL)
       │
       ▼
┌──────────────────┐
│  GitHub Client   │  Fetches repository metadata, files, and README
└──────────────────┘
       │
       ▼
┌──────────────────┐
│   Classifier     │  Determines repository type and structure
└──────────────────┘
       │
       ▼
┌──────────────────┐
│   Extractors     │  Run one after another:
│  ├─ OpenAPI      │  • Parse API specifications
│  ├─ README       │  • Extract examples from documentation
│  ├─ Code         │  • Analyze source code
│  ├─ GraphQL      │  • Parse GraphQL schemas
│  └─ MCP          │  • Detect existing MCP tools
└──────────────────┘
       │
       ▼
┌──────────────────┐
│  Deduplicator    │  Keeps one tool per name, preferring the richer source
└──────────────────┘
       │
       ▼
┌──────────────────┐
│   Generator      │  Produces output code in target language
└──────────────────┘
       │
       ▼
Output (MCP server code, package.json and README)
```

Each extractor produces a list of `ExtractedTool` objects with a standardized schema. The deduplicator keeps one tool per name (MCP introspection beats OpenAPI, which beats GraphQL, code and README) before the generator produces the final output.

---

## 📥 Supported Input Formats

### API Specifications

| Format      | Where the repository scan looks                                                                                    | Version Support           |
| ----------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------- |
| **OpenAPI** | `openapi.json/yaml/yml`, `swagger.json/yaml/yml` in the root, `api/`, `spec/`, `docs/`; `.well-known/openapi.json` | Swagger 2.0, 3.0.x, 3.1.x |
| **GraphQL** | `*.graphql` and `*.gql` files up to three directories deep                                                         | SDL schemas               |

The `@github-to-mcp/openapi-parser` package (and its `mcp-convert` CLI) additionally parses AsyncAPI, gRPC (`.proto`), Postman, Insomnia and HAR files into tool definitions. That parser is not part of the repository scan.

### Source Code Languages

| Language                   | What is extracted                                                                                                                                                                                                   |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **TypeScript/JavaScript**  | Typed methods with JSDoc descriptions (scanned in the repository scan)                                                                                                                                              |
| **Python**                 | `@mcp.tool`, `@server.tool` and `@app.tool` decorated functions (scanned)                                                                                                                                           |
| **Go, Java, Kotlin, Rust** | Route extractors exist in `packages/core` (`GoExtractor`, `JavaExtractor`, `RustExtractor`) but the repository scan does not feed them files: the tools they find have no handler code a generated server could run |

The OpenAPI generator in `@github-to-mcp/openapi-parser` can also analyze Express, FastAPI/Flask and Next.js route files to build an OpenAPI document (the web app's `/api/generate-openapi` route).

---

## 📤 Output Formats

### TypeScript Server

The default output is a TypeScript MCP server using the official `@modelcontextprotocol/sdk` package. `result.save(dir)` and the CLI write three files:

| File           | Description                                                                            |
| -------------- | -------------------------------------------------------------------------------------- |
| `index.ts`     | The stdio MCP server: tool list, dispatch and one handler per tool                     |
| `package.json` | Depends on `@modelcontextprotocol/sdk`, `npm start` runs `node index.ts` (Node 22.18+) |
| `README.md`    | The generated tool list with install and run instructions                              |

### Python Server

`--output python` writes `server.py`, `requirements.txt` and `README.md`. The server uses the MCP Python SDK (`mcp.server.Server` with `@server.list_tools()` and `@server.call_tool()` handlers, served over stdio) and needs the `mcp` and `httpx` packages.

### Go Server

`--output go` writes `main.go`, `go.mod` and `README.md`. The server uses [mark3labs/mcp-go](https://github.com/mark3labs/mcp-go) over stdio and needs Go 1.23 or newer. Run `go mod tidy && go build` in the directory first (`go mod tidy` fetches the dependencies and writes `go.sum`). Every tool the TypeScript server can run is in the Go server too, with the same behaviour: the GitHub tools (reading `GITHUB_TOKEN`), the OpenAPI and README requests (path, query and header parameters, JSON, form and multipart bodies, credentials from the environment, `API_BASE_URL`) and the GraphQL operations (`GRAPHQL_ENDPOINT`, `GRAPHQL_TOKEN`). The test suite compiles a Go server that mixes all three and calls it over stdio against a local HTTP server.

### JSON tool list

`--output json` writes `tools.json` with each tool's name, description and input schema, plus the repository classification and per-source counts.

### Client configuration

The CLI does not write per-client config files next to the server. Use `github-to-mcp install <url>` to add a server to Claude Desktop, Cursor or Roo Code, or copy the snippets in [Integrating with AI Assistants](#-integrating-with-ai-assistants). The `generate_claude_config` and `generate_cursor_config` tools of the stdio MCP server in `packages/mcp-server` produce the JSON for you.

---

## ⚠️ Limitations

<details>
<summary><strong>🔄 GitHub API Rate Limits</strong></summary>

- Unauthenticated requests: **60 per hour**
- Authenticated requests: **5,000 per hour**
- Large repositories may require multiple API calls

Provide a `GITHUB_TOKEN` to increase rate limits.

</details>

<details>
<summary><strong>📦 Repository Size</strong></summary>

- Repositories are read through the GitHub API, not cloned, so very large repositories can exhaust the rate limit
- Source scanning stops at two directory levels, so deeply nested code is not seen

</details>

<details>
<summary><strong>🎯 Tool Extraction Accuracy</strong></summary>

- OpenAPI specs produce the most accurate tools
- README extraction relies on consistent documentation formatting
- Source code analysis may miss dynamically defined routes
- Confidence scores indicate extraction reliability

</details>

<details>
<summary><strong>🌍 Language Support</strong></summary>

- TypeScript output is the most mature
- Python and Go output run the same tools as the TypeScript server; the Go server needs `go mod tidy` before it builds
- Only `.ts`, `.js` and `.py` source files are scanned for tools
- Tools extracted from OpenAPI specs make the HTTP request the operation describes (method, path, query and header parameters, and a JSON, URL-encoded form or multipart body, JSON preferred when the operation offers several). They call the server named by the operation, its path or the document (the first absolute URL, with variable defaults filled in), or the host in `API_BASE_URL`, and read credentials from environment variables such as `<SCHEME>_TOKEN`. Webhooks are skipped. A binary multipart field takes the file content as text.
- Tools found in READMEs are registered when the README shows a curl, fetch or axios request, and use the same request code. Tool names and function calls found in a README, and methods found in source code, have no request to make: they are skipped and reported ("N tools found, M skipped: no callable implementation"), never registered with a handler that fails or echoes

</details>

---

## 🔧 Troubleshooting

<details>
<summary><strong>❌ "Rate limit exceeded" errors</strong></summary>

Provide a GitHub token:

```bash
export GITHUB_TOKEN=ghp_xxxxxxxxxxxx
```

</details>

<details>
<summary><strong>❌ "Repository not found" errors</strong></summary>

- Verify the URL is correct
- For private repositories, ensure your token has `repo` scope
- Check that the repository exists and is accessible

</details>

<details>
<summary><strong>❌ "No tools extracted" results</strong></summary>

- Verify the repository contains API definitions or documented endpoints
- Try enabling all extraction sources: `--sources readme,openapi,code`
- Check that specification files follow standard naming conventions

</details>

<details>
<summary><strong>❌ Generated server fails to start</strong></summary>

- Ensure Node.js 22.18 or newer is installed (it runs `index.ts` directly)
- Run `npm install` in the generated directory, then `npm start`

</details>

<details>
<summary><strong>❌ Claude Desktop does not show the server</strong></summary>

- Verify the path in `claude_desktop_config.json` is absolute
- Restart Claude Desktop after configuration changes
- Check Claude Desktop logs for connection errors

</details>

---

## 🤝 Contributing

Contributions are welcome! Please see [CONTRIBUTING.md](CONTRIBUTING.md) for detailed guidelines on:

- Setting up the development environment
- Code style and formatting requirements
- Testing requirements
- Pull request process

### 🐛 Reporting Issues

When reporting issues, please include:

- Repository URL that caused the issue (if public)
- Error messages or unexpected behavior
- Node.js and pnpm versions
- Operating system

---

## ❓ FAQ

### What is GitHub to MCP?

A code generator that converts a GitHub repository or an OpenAPI spec into an MCP server. It classifies the repository, extracts tools from OpenAPI/Swagger specs, GraphQL schemas, source code and the README, and writes a TypeScript, Python or Go server plus client configuration.

### How do I use it from Claude, Cursor or another AI assistant?

Add `npx -y @nirholas/github-to-mcp-server` as a stdio MCP server (config above). Then ask, for example, "Convert the fastapi/fastapi repo into an MCP server" and the assistant calls `convert_repo`. A hosted Streamable HTTP endpoint with two read-only tools is also available at `https://modelcontextprotocol.name/mcp/github-to-mcp`.

### Do I need a GitHub token?

No for public repositories. Without `GITHUB_TOKEN` the GitHub API allows 60 requests per hour; with a token it allows 5,000 and private repositories become readable.

### Which languages can the generated server be written in?

TypeScript (default), Python (`--output python`) or Go (`--output go`).

### Which repositories can it read?

Public GitHub repositories, and private ones when a token is set. Specs and source code in many languages are analyzed; see [Supported Input Formats](#-supported-input-formats).

### Which Node.js version does it need?

Node.js 22.20+ or 24.5+.

### What license is it under?

All rights reserved. See [LICENSE](LICENSE).

### Is it free? What does it cost?

The web app at [github-to-mcp.modelcontextprotocol.name](https://github-to-mcp.modelcontextprotocol.name) shows no pricing and asks for no sign-in in this repository's code, and the CLI and library run locally. The source is not offered under an open-source license (see [License](#-license)).

### Does it use an LLM or an AI API key?

No. Tool extraction is deterministic parsing of specs, source files and the README, so no model key is needed. A `GITHUB_TOKEN` is optional (see above). The `search_code` tool of a generated server needs a token because GitHub requires one for code search.

### Does it work with private repositories?

Yes, with a GitHub token that can read the repository (`--token`, `GITHUB_TOKEN` or the `githubToken` option).

### How do I use a generated server in Claude Desktop, Cursor or VS Code?

Run `npm install` in the generated folder, then add an entry that runs `node /absolute/path/index.ts`. See [Integrating with AI Assistants](#-integrating-with-ai-assistants) for each client's file and JSON shape, or run `npx -y @nirholas/github-to-mcp install <url> --dry-run` to preview an automatic install.

### How does it compare with the official GitHub MCP server?

The official GitHub MCP server gives an assistant GitHub operations (issues, pull requests and so on) across your account. GitHub to MCP generates a separate server from the contents of one repository, so the assistant gets tools that mirror that repository's own API, functions and documentation.

---

## 📄 License

Copyright 2026 nirholas. All rights reserved. See [LICENSE](LICENSE).

---

## 🔗 Links

| Resource              | URL                                                                                                      |
| --------------------- | -------------------------------------------------------------------------------------------------------- |
| 📖 Documentation      | [github-to-mcp-docs.modelcontextprotocol.name](https://github-to-mcp-docs.modelcontextprotocol.name)     |
| 🌐 Web App            | [github-to-mcp.modelcontextprotocol.name](https://github-to-mcp.modelcontextprotocol.name)               |
| 📦 npm Package        | [npmjs.com/package/@nirholas/github-to-mcp](https://www.npmjs.com/package/@nirholas/github-to-mcp)       |
| 🔗 MCP Specification  | [modelcontextprotocol.io](https://modelcontextprotocol.io)                                               |
| 📘 MCP TypeScript SDK | [github.com/modelcontextprotocol/typescript-sdk](https://github.com/modelcontextprotocol/typescript-sdk) |
| 🐍 MCP Python SDK     | [github.com/modelcontextprotocol/python-sdk](https://github.com/modelcontextprotocol/python-sdk)         |
| 💬 Discussions        | [github.com/nirholas/github-to-mcp/discussions](https://github.com/nirholas/github-to-mcp/discussions)   |

---

<p align="center">
  Built by <a href="https://x.com/nichxbt">nich</a>
</p>

---

## 🌐 Live HTTP Deployment

**GitHub to MCP** is deployed and accessible over HTTP via [MCP Streamable HTTP](https://modelcontextprotocol.io/specification/2025-03-26/basic/transports#streamable-http) transport, with no local installation required. It is a small gateway that exposes two read-only GitHub lookup tools; it does not run the repository converter (use the web app or the CLI for that).

**Endpoint:**

```
https://modelcontextprotocol.name/mcp/github-to-mcp
```

### Connect from any MCP Client

Add to your MCP client configuration (Claude Desktop, Cursor, SperaxOS, etc.):

```json
{
  "mcpServers": {
    "github-to-mcp": {
      "type": "http",
      "url": "https://modelcontextprotocol.name/mcp/github-to-mcp"
    }
  }
}
```

### Available Tools (2)

| Tool            | Description         |
| --------------- | ------------------- |
| `get_repo_info` | Get repository info |
| `search_repos`  | Search repositories |

### Example Requests

**Get repository info:**

```bash
curl -X POST https://modelcontextprotocol.name/mcp/github-to-mcp \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_repo_info","arguments":{"owner":"nirholas","repo":"universal-crypto-mcp"}}}'
```

**Search repositories:**

```bash
curl -X POST https://modelcontextprotocol.name/mcp/github-to-mcp \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"search_repos","arguments":{"query":"mcp server crypto"}}}'
```

### List All Tools

```bash
curl -X POST https://modelcontextprotocol.name/mcp/github-to-mcp \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

### Also Available On

- **All gateway servers**: see the full catalog at [modelcontextprotocol.name](https://modelcontextprotocol.name)

> Powered by [modelcontextprotocol.name](https://modelcontextprotocol.name), the open MCP HTTP gateway

## Documentation

Full documentation site: **https://github-to-mcp-docs.modelcontextprotocol.name/** (Cloudflare Pages; build and deploy steps in [mkdocs/docs/contributing/docs-deployment.md](mkdocs/docs/contributing/docs-deployment.md)).

Web app: **https://github-to-mcp.modelcontextprotocol.name** (Next.js on Google Cloud Run, served through a Cloudflare Worker proxy).

- [Getting started](docs/getting-started.md) covers install and first run.
- [Examples](docs/examples.md) has copy-paste snippets.

## Star History

[![Star History Chart](https://api.star-history.com/svg?repos=nirholas/github-to-mcp&type=Date)](https://www.star-history.com/#nirholas/github-to-mcp&Date)

<!-- three.ws:growth -->

## Support the project

If github-to-mcp saves you time, **[star it on GitHub](https://github.com/nirholas/github-to-mcp)**. Stars are how other developers and AI agents find the repositories worth trusting, and they cost you one click.

Know someone who would use it? [Post on X](https://twitter.com/intent/tweet?text=github-to-mcp%3A%20Convert%20GitHub%20repositories%20to%20MCP%20servers%20automatically&url=https%3A%2F%2Fgithub.com%2Fnirholas%2Fgithub-to-mcp) · [Share on Bluesky](https://bsky.app/intent/compose?text=github-to-mcp%3A%20Convert%20GitHub%20repositories%20to%20MCP%20servers%20automatically%20https%3A%2F%2Fgithub.com%2Fnirholas%2Fgithub-to-mcp) · [Share on LinkedIn](https://www.linkedin.com/sharing/share-offsite/?url=https%3A%2F%2Fgithub.com%2Fnirholas%2Fgithub-to-mcp) · [Submit to Hacker News](https://news.ycombinator.com/submitlink?u=https%3A%2F%2Fgithub.com%2Fnirholas%2Fgithub-to-mcp&t=github-to-mcp%3A%20Convert%20GitHub%20repositories%20to%20MCP%20servers%20automatically) · [Share on Reddit](https://www.reddit.com/submit?url=https%3A%2F%2Fgithub.com%2Fnirholas%2Fgithub-to-mcp&title=github-to-mcp%3A%20Convert%20GitHub%20repositories%20to%20MCP%20servers%20automatically)

## Built for AI agents too

Coding agents and LLM tooling can read this repo directly: [AGENTS.md](./AGENTS.md), [llms.txt](./llms.txt), [llms-full.txt](./llms-full.txt). Point an agent at `https://github.com/nirholas/github-to-mcp` and it has the context it needs.

## More from the same author

- [All repositories by nirholas](https://github.com/nirholas/nirholas#readme): the full catalog, grouped by topic
- [three.ws](https://three.ws): the platform for 3D AI agents with Solana wallets, a skill marketplace and x402 payments
- Questions or ideas: [open an issue](https://github.com/nirholas/github-to-mcp/issues) or [start a discussion](https://github.com/nirholas/github-to-mcp/discussions)

## Contributors

[![Contributors](https://contrib.rocks/image?repo=nirholas/github-to-mcp)](https://github.com/nirholas/github-to-mcp/graphs/contributors)

<!-- /three.ws:growth -->

<!-- nirholas:watermark -->

---

<p align="center">
  Built by <a href="https://github.com/nirholas"><b>nirholas</b></a> · <a href="https://x.com/nichxbt">@nichxbt</a> · <a href="https://github.com/nirholas">github.com/nirholas</a>
</p>

<!-- /nirholas:watermark -->
