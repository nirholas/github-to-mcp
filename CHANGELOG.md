# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

#### Web Application Enhancements

- **Interactive Playground**: Test MCP tools in real-time with dynamic form generation
  - Resizable split-panel interface with drag-to-resize functionality
  - Tool search and filtering with category chips
  - Dynamic parameter forms based on JSON schemas
  - Mock execution with formatted JSON responses
  - Demo mode with sample tools for first-time users
- **Generation Progress Indicator**: Multi-step visual progress tracking
  - Circular progress ring with percentage display
  - 4 weighted steps (Fetching, Classifying, Extracting, Generating)
  - Real-time tools found counter
  - Error state handling per step
- **Branch/Tag/Commit Selection**: Choose specific Git references for conversion
  - GitHub API integration for fetching branches and tags
  - Commit SHA support
  - Default branch detection
  - Search/filter within refs
- **Claude Config Export**: One-click configuration setup
  - NPX method (zero-install)
  - Local method (clone and build)
  - Python method (Python-based server)
  - Copy to clipboard with visual feedback
  - Download as JSON file
- **Advanced Tool Filtering**: Enhanced tool discovery and exploration
  - Real-time search across names and descriptions
  - Category filters (OpenAPI, GraphQL, README)
  - Sort options (Alphabetical, Source Type, Confidence)
  - Results counter
- **Enhanced Tool Display**: Improved tool list UI
  - Collapsible tool cards with schema display
  - Source type badges with color coding
  - Expand/collapse all functionality
  - Grouped view when sorting by source
- **SplitView Component**: Reusable resizable panel layout
  - Mouse drag interaction for resizing
  - Maximize/minimize buttons for each panel
  - Configurable minimum widths
  - Smooth transitions and hover effects

#### Developer Experience

- Comprehensive component documentation
- TypeScript interfaces for all props
- Custom hooks for state management
- Memoization for performance optimization

## [1.1.0] - 2026-12-10

npm: `@nirholas/github-to-mcp@1.1.0` and `@nirholas/github-to-mcp-server@1.1.0`. A minor release: it adds Go output and real handlers, and removes `--watch`, `createRedisCacheFromUrl`, `GenerationResult.download()` and the LangChain exporter, none of which worked.

### Added

- `--output go` and `outputLanguage: 'go'` write a Go MCP server (`main.go`, `go.mod`, `README.md`). `save()` now follows the output language: Python writes `server.py`, `requirements.txt` and `README.md`, where the CLI used to write only `server.py` and the library wrote TypeScript files whatever the language
- `GenerationResult.files(language?)` returns the files `save()` writes as an object, without touching disk. The Docker generator (`generateDockerfile`, `generateDockerCompose`, `generateDockerIgnore`, `dockerImageName`) is now exported from the core package and covers TypeScript, Python and Go (a multi-stage image for Go)
- `go` is accepted by the `output_language` argument of the MCP server's `convert_repo` and `stream_convert` tools, and by `export_docker`
- Additional extraction patterns for Rust MCP servers
- Support for extracting tools from TypeDoc comments

### Changed

- Improved error messages for rate limiting
- Refactored ConversionResult to use new ToolList and ClaudeConfigExport components
- Enhanced GithubUrlInput with optional branch selector integration

### Fixed

- The README now says why the Go, Java and Rust extractors are not part of the repository scan (their tools have no handler code). A test pins which languages the scan reads
- Tools extracted from an OpenAPI document had no handler, so calling one in a generated server failed with a ReferenceError. Each now makes the HTTP request its operation describes (method, path, query and header parameters, JSON body, server URL from the document or `API_BASE_URL`, credentials from environment variables), in both the TypeScript and Python servers. Webhooks, which cannot be called, are no longer turned into tools. Shared `$ref` parameters, bodies and schemas inside the document are now resolved, so they reach the tool schemas
- A generated server no longer registers a tool whose handler cannot run. Tools found in a README or in source code called an undefined `api` or `sdk` object (a ReferenceError on the first call), and the Python server answered with a "TODO: Implement" echo. A tool is now registered only when it has a request to make (an OpenAPI operation, or a `curl`, `fetch` or `axios` request with a literal URL shown in the README, both sent through the same request code), is one of the four GitHub tools, or is a GraphQL operation. Everything else is skipped and reported as "N tools found, M skipped: no callable implementation": in `GenerationResult.skipped`, in the CLI output and JSON, in the MCP server's summaries and under "Not included" in the generated README. Credentials in README examples are read from environment variables, never copied. A test compiles each generated TypeScript server and checks each Python server for names it uses without defining
- The Go generator emitted "TODO: Implement" echoes, a "not implemented" result and an `inputSchema` string parameter, passed `NewToolResultError` an argument it does not take, left out every HTTP tool, and could not be reached from `generate()` or the CLI at all. `--output go` and `outputLanguage: 'go'` now write `main.go`, `go.mod` and a README, and the server runs every tool the TypeScript server runs: the four GitHub tools (reading `GITHUB_TOKEN`), the OpenAPI and README requests (path, query and header parameters, JSON, form and multipart bodies, credentials from the environment, `API_BASE_URL`) and the GraphQL operations (`GRAPHQL_ENDPOINT`, `GRAPHQL_TOKEN`). The module pins mark3labs/mcp-go v0.45.0 (Go 1.23): the generated code was written against v0.6.0's API, which has no `WithArray`, `WithObject` or `WithToolCapabilities` and a different handler signature, so it did not compile. A test builds a Go server that mixes all three kinds of tool with the Go toolchain and calls it over stdio against a local HTTP server, checking requests, bodies, credentials, the GraphQL query and variables and the configuration errors (it skips itself when Go or the module download is unavailable). The unused `edge-compatible` module, which held only stubs, is removed
- GraphQL tools posted a query that could not work: the endpoint was invented (`https://api.github.com/repos/<owner>/<repo>/graphql`, which does not exist) and the query asked only for `__typename`. A tool now sends a real query. Its selection set comes from the schema's return type (three levels deep, no type revisited on a path, unions as `__typename` plus `... on` fragments), its arguments are passed as variables with their declared types (`$ids: [ID!]!`), and types resolve across all the schema files. The endpoint is the one the repository states (`.graphqlrc`, `codegen.yml`, a schema comment or the README); placeholder hosts and documentation links are never taken. When none is stated the tools are still registered and fail at call time with a message naming `GRAPHQL_ENDPOINT`, as OpenAPI tools do for `API_BASE_URL`. `GRAPHQL_ENDPOINT` overrides a stated endpoint, `GRAPHQL_TOKEN` is sent as a bearer token. An operation that names a type the schema does not define is skipped and reported. Tests send each request from the TypeScript, Python and Go servers to a local HTTP server and check the query, the variables and the endpoint, and validate every generated document against the schema
- Streaming generation found no GraphQL tools because it called methods that do not exist on the GitHub client. It now shares the code the other path uses
- The Python server's `search_code` pasted the query into the URL unencoded (a query with `&`, `#` or a space searched for something else) and its GitHub tools never sent `GITHUB_TOKEN`, so code search could not work at all and the other three stopped at 60 requests an hour, unlike the TypeScript and Go servers. They now send the token as a bearer token, percent-encode the query and file paths, and answer a refused search with the message that names `GITHUB_TOKEN`. A test runs the generated server against a local HTTP server and checks the URLs and headers
- The TypeScript server's `list_files` and `read_file` pasted the file path into the URL unencoded, so a path with `#`, `?` or a space named another file or was cut off. Each segment is now percent-encoded, as in the Python and Go servers
- The configuration error a generated TypeScript or Python server raises when its API document names no server URL suggested `https://api.example.com/v1`. It now says to set `API_BASE_URL` to the base URL of the API, as the Go server does
- The LangChain exporter (`langchain-exporter.ts`) is removed. Nothing exported it, the CLI and docs never mentioned it, and it invented a REST path for each tool from its name (`guessEndpoint`) with `https://api.example.com` as the default host. Its test file goes with it
- `createRedisCacheFromUrl` is removed from the cache module. It was documented as a stub and always threw "requires a Redis client library". `createRedisCache({ client })` takes the ioredis or node-redis client you already have
- `--watch` (`-w`) is removed from the CLI. It watched a directory and then only printed "Watch mode analyzes local directories for tool definitions"; the generator reads repositories from GitHub and has no local-directory mode. The `chokidar` dependency goes with it
- `validate --url <url>` printed "URL validation not yet supported" and exited 1 whatever the URL held, and the command demanded a file argument even with `--url`. It now fetches the file (a non-200 answer is reported with its status) and checks it like a local one, and `validate` with neither a file nor a URL says so. A test runs the CLI against a local HTTP server
- A quiet batch run (`-q` with several repositories) wrote nothing and still printed "Saved all", because the save sat inside the block that prints results. A batch also ignored `--output json` and always wrote servers. The CLI now saves through one function (`cli-output.ts`) for single, batch and interactive runs
- An OpenAPI spec generated from source code (`generateOpenApiFromCode`, the `generate_openapi` tool) named `http://localhost:3000` as its server when no base URL was given, so tools built from it sent requests to the reader's own machine. It now leaves `servers` out unless a base URL or servers are supplied
- The `get_tool_template` tool of the MCP server returned templates with a `TODO: Implement tool logic` placeholder that answered `Executed <tool>`. The handler now returns the arguments it received as JSON, a working starting point. The Python template also lacked the commas between parameters, listed optional parameters before required ones, and used `Any` and `json` without importing them, so it did not compile
- Streaming generation found no code tools and no tools in an existing MCP server's source. It called `searchCode`, `getFile` and `extract` on objects that have none of them and swallowed the error. Both pipelines now share one reader (`code-source.ts`): source files two directories deep for code tools (tests, config and build output skipped), three deep for MCP servers (TypeScript, JavaScript and Python)
- `GenerationResult.download()` is removed. It only logged "Download functionality requires browser environment" and nothing called it (the web app zips files itself with JSZip). `save(outputDir)` writes the generated files
- Streaming generation found no tools in an OpenAPI document because it called `getFile` and `map` on values of the wrong type. It now reads the document the same way the other path does
- Generated OpenAPI handlers now call the server named by the operation or its path before the document's `servers` (the first absolute URL, with variable defaults filled in), and send `application/x-www-form-urlencoded` and `multipart/form-data` bodies, with a binary field sent as a file part, when the operation declares only those. JSON is still preferred when the operation offers it. Tests send each request to a local HTTP server, from both the TypeScript and Python servers
- `package-bin.test.ts` failed on a fresh install because `tsx` was missing from the core package's devDependencies. It is added (4.23.15) with the lockfile, and the test now runs the CLI against the parser source so it does not need a build
- `install --cursor` wrote servers under `mcp.servers`, a key Cursor ignores. It now writes `mcpServers` to `~/.cursor/mcp.json`. The Claude Desktop path on Linux is now `~/.config/Claude/` as documented, an unparseable existing client config is no longer overwritten, and the Cursor guide shows the real config file
- The web app's convert progress was a timer: the loading steps advanced on fixed delays whether or not the repository had been read, and the batch converter added a random amount to each bar every 500 ms. The steps now follow the generator's own events (`/api/convert/stream` forwards `start`, `classified`, each source's result, `generating` and `complete`, and ends the generation when the browser disconnects). The percentage and the "tools found" count are the generator's own numbers and the bar is indeterminate until the first one arrives. A failed run marks the step that was running as failed and says what to do (rate limit: set `GITHUB_TOKEN`; not found: check the URL and that the repository is public). A Cancel button stops the request. The batch converter shows an indeterminate bar per running item. Cancelling or resetting while `?url=` was in the address bar no longer restarts the conversion, and Recent Conversions now fills in (the streaming path never recorded history). `/api/convert` and `/api/convert/stream` return the same payload, built in one place, and the unused `/api/stream` route (which emitted its events only after the work had finished) is removed. Tests cover the event mapping, SSE parsing across chunk boundaries and the error messages
- The web app's "Cloud Deploy" feature is removed (the Deploy button on results, the `/dashboard` page and its nav link and product card, `/api/deploy`, `/api/mcp/[serverId]`). It never deployed anything: `/api/deploy` stored nothing on a server and returned a made-up region and zero usage, the endpoint it handed out (`/api/mcp/<id>`) ignored the id and answered with two built-in demo tools, and the dashboard showed a hard-coded "+12%" trend and a pause switch that only changed browser storage. Running a generated server means running its code, so use the downloaded zip (`node index.ts` on Node 22.18 or newer, with a Dockerfile included) or the CLI. `/dashboard` redirects to `/convert`
- The branch and tag selector on the convert page is switched off. The generator reads the default branch whatever ref was chosen, so the selector changed the URL and nothing else
- The web Playground ran nothing. "Demo mode" listed built-in sample tools as if they came from your repository, "Mock execution" answered every call with a canned JSON reply, and the session manager behind `/api/playground/v2/*` returned made-up tools and results for any server. The session manager now uses the MCP SDK client: it connects over stdio, SSE or streamable HTTP, lists the server's real tools, resources and prompts, and returns what the server answers (stderr lines from a stdio server appear as the call's logs). The sample tools, the mock path and the unused mock server in `lib/mcp-testing.ts` are removed. With no server connected the Playground says so and offers Convert a Repo and Load Server File. Where the host cannot run a server, the tester says so plainly (Execute stays disabled) and lists what to run: `npx tsx <name>-mcp-server.ts`, a local `pnpm --filter @github-to-mcp/web dev`, or a remote HTTP or SSE URL in Playground v2. `GET /api/playground/capabilities` reports what the host allows. Tests run the manager against a real MCP server over HTTP and stdio
- Starting a process from a web request is now off unless the host opts in. The v1 sandbox (`/api/playground/{connect,execute,tools,disconnect,sessions}`) wrote client-supplied code to a temp file and ran it with `npx tsx` behind a regex blocklist, and stdio connections in v2 ran any command, so on a public host either was remote code execution. Both answer 403 (`LOCAL_EXECUTION_DISABLED`) unless `NODE_ENV=development` or `PLAYGROUND_ALLOW_LOCAL_EXECUTION=true`. Connections to HTTP and SSE servers are always allowed, but unless local execution is allowed the host refuses addresses that resolve to loopback, private or link-local ranges (`PRIVATE_ADDRESS`), so the Playground cannot be pointed at the host's own network. `POST /api/playground/v2/connect` rejects the old `generatedCode` field
- Playground share links, embed snippets and the address bar carried the request headers (an `Authorization` token or API key) in the URL, where history, logs and whoever receives the link keep them. Headers and stdio `env` values are never written to a URL now, a link that still carries a `headers` parameter ignores it, the share dialog says what was left out, and a `streamable-http` link written by the share dialog opens again (the page only understood `http`). A test pins the URL builder and reader
- The web app's `/api/edge` route is removed. It advertised a "Vercel Edge" server but generated tool handlers that only returned "Not implemented", from tool names it guessed out of README text. Nothing in the app called it. Use the convert page, the CLI or the library to generate a server.
- `apps/web/public/schema.json` is removed. It was not linked from any page and carried an `aggregateRating` (5 stars from 1 review) that nobody ever gave, plus an out-of-date version. The JSON-LD in the site layout is unchanged and has no rating.
- The sitemap no longer stamps every URL with the time of the request as its last-modified date, and now lists `/playground/v2`.
- `apps/web/public/llms.txt` and `llms-full.txt` are the same files as the repository root copies again: no `--watch` flag (the CLI has none), the `python` and `go` output formats, `validate`, and the rule that a GraphQL endpoint must be stated in the repository or supplied through `GRAPHQL_ENDPOINT`.
- Web copy that promised more than the code does is corrected: the Playground cards and banners no longer say tools run in a sandbox or in demo mode, the Convert card no longer claims a "Popular" badge, the "REST API" card is now the Node.js library card, and the install banner says what the command writes (the server files and the client config entry) rather than "installs dependencies".
- The Docker generator wrote Dockerfiles for a layout the generator never produces: `COPY dist`, `npm run build`, `python -m mcp_server`, a health check that probed nothing and an exposed port, for servers that speak stdio and listen on no port. The core generator was not exported, and the MCP server's `export_docker` tool and the web app each carried their own copy of the templates. The files now match what `save()` writes (TypeScript `node index.ts` on `node:22-alpine`, Python `server.py` on `python:3.12-slim`, Go built by `go mod tidy && go build` into an `alpine` image), run as a non-root user, expose no port, and quote description, label and environment values so they stay on one line. `export_docker` uses it, loses its `port`, `include_healthcheck` and `multi_stage` arguments, and returns the `docker run -i` commands and the MCP client entry. The stale `templates/` Dockerfile files, which nothing read, are removed
- The web app's zip download held a hand-written `package.json` whose `start` script ran an `index.ts` the zip did not contain, plus a README written by the page. It now holds the files the CLI's `save()` writes, plus a Dockerfile, `.dockerignore` and `docker-compose.yml`, and a `python/` folder for the Python server. The Claude and Cursor config snippets pointed at `npx tsx <name>-mcp/index.ts` and `python -m <name>_mcp`, which do not exist, and now use the paths the generated README gives. The ChatGPT tab is removed: it showed a stdio config for a file name the app never produced, and ChatGPT connects to remote MCP servers rather than stdio ones. The Manual Configuration snippet named a `<name>-server.js` file that is never written
- The web app's unused `/api/export-docker` route, `DockerExport` component and `useDockerConfig` hook are removed. They carried their own copies of the wrong Dockerfile templates and nothing rendered them
- Run instructions in the web app and the MCP server named files and packages that do not exist. The "Claude Desktop Configuration" panel on the result page offered `npx -y @github-to-mcp/<name>` (no such package is published) and `python -m <name>`; it duplicated the real config tabs and is removed. The Playground's "tools cannot run here" message, the Playground v2 connect error and the policy message told people to run `npx tsx <name>-mcp-server.ts`; they now say to unzip the download, `npm install` and `node index.ts`. The code tab downloads `index.ts` or `server.py`, the names the generated configs use. The MCP server's `github-to-mcp://docs/quick-start` resource used a `--language` flag and `--output ./mcp-server.ts` that the CLI does not have; it now shows `--output python` and `--dir`
- The VS Code extension wrote its own stub servers: Export and Configure Claude Desktop produced an `index.js` whose tool handlers returned placeholder text, with an out-of-date SDK range. Both now write the files the core generator writes (the same ones the CLI saves: `index.ts` or `server.py` with the real handlers, plus `package.json` or `requirements.txt` and a README), and conversion itself runs through the core `StreamingGenerator` so the notification shows the generator's real progress. The hand-written `global.d.ts` that shadowed the core package's types, `github-api.ts`, `mcp-config.ts` and the old `convert` command are removed
- VS Code: tool parameters never appeared in the Tools Explorer or the tool panel (the code read a field the extractor does not set) and now do, following `showToolParameters`. The "Test Tool" button and output box in the tool panel are removed: nothing could run a tool, and the output it showed was invented. Schema defaults and enum values are escaped in the panel's HTML
- VS Code: the Cursor config used a `mcp.servers` shape Cursor does not read and now uses `mcpServers`. Configs name the exported `index.ts` or `server.py` (not `index.js`) and show the folder the files were exported to, or an obvious placeholder path with a note when nothing was exported
- VS Code: Configure Claude Desktop overwrote a `claude_desktop_config.json` that was not valid JSON. It now stops with an error and leaves the file alone. A failed conversion no longer shows a success state in the status bar
- VS Code settings: `githubToken` is used for conversions (with `GITHUB_TOKEN` as fallback and a Set GitHub Token action on a rate limit), and `defaultPlatform`, `defaultOutputDirectory`, `showToolParameters` and `logLevel` are now read. `defaultRuntime` accepts `typescript` and `python` (an old `node` value is treated as `typescript`). `autoConfigureClaude` is removed: nothing read it. "Browse Server Registry" is now "Browse Example Repositories" (the command id is unchanged), because it is a short fixed list shipped with the extension, not a registry. The Validate command says it checks structure and does not run the server
- VS Code README and IMPLEMENTATION.md describe what the extension does today (no screenshots that were not shipped, no MIT badge, Node 22.18 for exported TypeScript servers). Go output is CLI, library, MCP server and Docker only: the web app and the extension write TypeScript and Python. The extension's `test` script runs the manifest and export tests (`tests/vscode-*.test.ts`)
- Unreferenced web code that carried the same made-up commands is removed: the per-platform install guide (`components/install`, `usePlatformDetection`) that suggested `npx @github-to-mcp/<name>` and `killall Claude`, and the `GenerationProgress` component and `useGenerationProgress` hook (a manual step tracker nothing rendered)
- Edge case in Python decorator parsing with multiline strings
- TypeScript type safety in LoadingSteps component

---

## [1.0.2] - 2026-12-10

npm: `@nirholas/github-to-mcp@1.0.2` and `@nirholas/github-to-mcp-server@1.0.2`.

### Added

- The MCP server is published as `@nirholas/github-to-mcp-server` (`npx -y @nirholas/github-to-mcp-server`) with `mcpName` `io.github.nirholas/github-to-mcp` and a matching server.json for the MCP Registry.
- README for the core package on npm, and a README FAQ.

### Fixed

- The MCP server package could not install from npm: it depended on the unpublished `@github-to-mcp/openapi-parser` and an npm scope this project does not own. The parser is now bundled and its runtime dependencies declared, and the built bin is tested over stdio.
- `serverInfo.version` and `github-to-mcp --version` reported a hardcoded 1.0.0; both now read package.json.
- README CLI examples used flags that do not exist (`--language`, `--output <dir>`); they now use `--output <format>` and `--dir`.
- The MCP server API docs described functions the package never exported; they now document `server`, `TOOLS`, the 14 tools, 4 resources and 8 prompts.
- License badge, package metadata and server.json now match LICENSE (all rights reserved).

## [1.0.0] - 2026-01-11

### Added

#### Core Features

- **Universal Conversion Engine**: Convert any GitHub repository into an MCP server
- **Smart Detection**: Automatic extraction from OpenAPI specs, README patterns, and code
- **Repository Classification**: Auto-identify repo type (api-sdk, mcp-server, cli-tool, library, documentation)
- **Universal Tools**: Every repo gets 4 base tools (get_readme, list_files, read_file, search_code)

#### Extraction Sources

- OpenAPI/Swagger specification parsing
- README.md tool list extraction
- Python `@mcp.tool` decorator detection
- TypeScript/JavaScript `server.tool()` pattern detection
- Package.json metadata extraction

#### Web Application

- Modern Next.js 14 web interface
- Dark/Light theme support with persistence
- Conversion history with localStorage
- Real-time tool preview
- One-click config generation for Claude, Cursor, ChatGPT
- Download MCP server code

#### CLI

- `npx @nirholas/github-to-mcp <url>` command
- JSON output support
- Configurable output directory
- Verbose logging option

#### Developer Experience

- Full TypeScript support with strict mode
- Comprehensive type definitions
- Programmatic API for integration
- Monorepo structure with pnpm workspaces

### Technical Details

#### Packages

- `@nirholas/github-to-mcp` - Core conversion engine
- `@github-to-mcp/openapi-parser` - OpenAPI specification parser
- `@github-to-mcp/web` - Next.js web application

#### Dependencies

- Next.js 14.2
- React 18.3
- TypeScript 5.5
- Tailwind CSS 3.4
- Radix UI primitives

#### Browser Support

- Chrome 90+
- Firefox 88+
- Safari 14+
- Edge 90+

### Security

- Input validation for all GitHub URLs
- Rate limiting on API endpoints
- Security headers (CSP, HSTS, X-Frame-Options)
- No persistent data storage

### Known Issues

- Large repositories (>1000 files) may timeout on free tier
- Private repositories require GitHub token
- Some edge cases in Python multiline string parsing

---

## Version History Summary

| Version | Date       | Highlights      |
| ------- | ---------- | --------------- |
| 1.0.0   | 2026-01-11 | Initial release |

---

## Migration Guides

### Upgrading to 1.x

This is the initial release. No migration needed.

---

## Release Schedule

- **Patch releases** (1.0.x): As needed for bug fixes
- **Minor releases** (1.x.0): Monthly with new features
- **Major releases** (x.0.0): When breaking changes are necessary

---

[Unreleased]: https://github.com/nirholas/github-to-mcp/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/nirholas/github-to-mcp/releases/tag/v1.0.0
