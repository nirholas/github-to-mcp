# GitHub to MCP: web application

The web interface for [github-to-mcp](../../README.md). Paste a GitHub repository URL, watch the generator read it, and download the MCP server it writes (TypeScript, with a Python copy), a Dockerfile, and a config for Claude Desktop, Cursor, VS Code or Claude Code. A Playground connects to a real MCP server and runs its tools.

Built with Next.js 15 (App Router), React 18 and TypeScript. The conversion itself is the `@nirholas/github-to-mcp` library, the same code the CLI runs.

## What the app does

- **Convert** (`/convert`): reads a repository's OpenAPI specs, README, source code and GraphQL schemas, and lists the tools it found. Progress comes from the generator's own events over Server-Sent Events. A step moves only when the generator reports it, and the percent bar appears only once the generator reports one.
- **Downloads**: a zip of the files the CLI writes (`index.ts`, `package.json`, `README.md`, and a `python/` folder with `server.py` and `requirements.txt`) plus `Dockerfile`, `.dockerignore` and `docker-compose.yml`. Single-file downloads and the tools as JSON are there too.
- **Configs**: ready-to-paste entries for Claude Desktop, Cursor, VS Code and Claude Code. They start the downloaded server with `node /absolute/path/to/index.ts`, so replace the path with where you unzipped it.
- **Batch** (`/batch`): converts a list of repositories, three at a time, and reports each real result or error.
- **Playground** (`/playground` and `/playground/v2`): connects to an MCP server, lists its real tools, resources and prompts, and calls them. See [Playground](#playground).

The Go server output (`--output go`) is available from the CLI and the library. The web app writes TypeScript and Python.

## Run it

Needs Node.js 22.20 or newer (or 24.5+) and pnpm. From the repository root:

```bash
pnpm install
pnpm --filter @github-to-mcp/openapi-parser build
pnpm --filter @nirholas/github-to-mcp build
cd apps/web
pnpm dev            # http://localhost:3000
```

Production build: `pnpm build` then `pnpm start`. The repository's root `Dockerfile` builds this app into one image (it listens on `PORT`, default 8080):

```bash
docker build -t github-to-mcp-web .
docker run -p 8080:8080 github-to-mcp-web
```

### Environment variables

| Variable                           | Used for                                                                                                                                                                         |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GITHUB_TOKEN`                     | Optional. Raises the GitHub API rate limit for `/api/convert` and `/api/convert/stream` (60 to 5000 requests an hour) and lets them read private repositories the token can see. |
| `PLAYGROUND_ALLOW_LOCAL_EXECUTION` | Set to `true` to let the Playground start processes on the machine that runs the app. Off by default outside development. See [Playground](#playground).                         |
| `NEXT_PUBLIC_API_URL`              | Base URL used for server-side API calls when there is no browser origin. Defaults to `http://localhost:3000`.                                                                    |

## API routes

| Route                                          | What it does                                                                                                                                                                                                                                                                     |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/convert`                            | Body `{ "url": "https://github.com/owner/repo" }`. Returns the whole result as JSON: `name`, `tools`, `code`, `pythonCode`, `claudeConfig`, `cursorConfig`, `files`, `metadata`, `skippedTools`. Missing or malformed URL: 400. Unknown repository: 404. GitHub rate limit: 429. |
| `GET /api/convert/stream?url=...`              | The same conversion as Server-Sent Events: `step`, `progress`, `found`, `result`, `error`, `done`. The wire format is in `lib/convert-stream.ts`.                                                                                                                                |
| `POST /api/generate-openapi`                   | Body `{ "files": [{ "path", "content" }], "options" }`. Generates an OpenAPI document from the source files you send.                                                                                                                                                            |
| `GET /api/playground/capabilities`             | Says whether this host may start processes (`localExecution`) and which transports a connection may use.                                                                                                                                                                         |
| `/api/playground/*` and `/api/playground/v2/*` | Connect, list tools, resources and prompts, execute, disconnect.                                                                                                                                                                                                                 |

## Playground

The Playground can only run a tool by talking to a real MCP server. There are no built-in sample tools and no canned results. What a host allows depends on its policy (`lib/playground-policy.ts`):

- **HTTP and SSE servers** (a URL of a server somebody already runs) are allowed everywhere. Addresses on the host's own network (localhost, private ranges, cloud metadata) are refused unless local execution is allowed.
- **stdio servers and the generated code of a conversion** need a process started on the machine running the app. That lets any visitor run code there, so it is allowed only when `NODE_ENV` is `development` or `PLAYGROUND_ALLOW_LOCAL_EXECUTION=true`. On the public site it is off: the Playground says so and shows how to run the server yourself (download the zip, `npm install`, `node index.ts`), or to run the app locally.

Share links carry the transport and its non-secret fields in the URL. Authorization headers and tokens are never put in a link.

## Layout

```
apps/web/
  app/                 Next.js routes: /, /convert, /batch, /playground, /playground/v2, /api/*
  components/          UI. convert/ (result, tools, configs, loading steps), playground/, batch/, ui/
  hooks/               use-streaming-conversion, use-mcp-* (Playground), useBatchConversion, ...
  lib/                 convert-payload.ts, convert-stream.ts, playground-policy.ts, api/session-manager.ts
  types/               Shared types
```

## Develop

```bash
pnpm typecheck     # tsc --noEmit
pnpm lint          # eslint
pnpm test          # vitest
```

The tests for the conversion payload, the stream protocol, the Playground session manager and share links live in the repository's root `tests/` folder (`tests/web-*.test.ts`) and run with the root `npx vitest run`.

## Deployment

The app is a standard Next.js server (`next start`) and also builds into the root `Dockerfile`. The project site runs on Cloudflare in front of a Next.js server. `vercel.json` in this folder is left from an earlier setup and is not part of the documented deploy path.

## License

All rights reserved. See [LICENSE](../../LICENSE). More: [Playground developer guide](./PLAYGROUND_GUIDE.md), [root README](../../README.md).
