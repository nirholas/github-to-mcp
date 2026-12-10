# Configuration Options

Complete reference for the options that exist in the code. The CLI is `packages/core/src/cli.ts`; the library options are `GithubToMcpOptions` in `packages/core/src/types.ts`.

## CLI Options

| Option              | Type                                 | Default               | Description                                    |
| ------------------- | ------------------------------------ | --------------------- | ---------------------------------------------- |
| `-o, --output`      | `'typescript' \| 'json' \| 'python' \| 'go'` | `typescript`          | Output format                                  |
| `-d, --dir`         | `string`                             | `./mcp-tools`         | Parent output directory (`<dir>/<repo-name>/`) |
| `-f, --file`        | `string`                             |                       | File containing GitHub URLs                    |
| `--sources`         | `string`                             | `readme,openapi,code` | Comma-separated extraction sources             |
| `--token`           | `string`                             | `$GITHUB_TOKEN`       | GitHub token                                   |
| `--no-cache`        | `boolean`                            | `false`               | Skip the cache                                 |
| `--follow-docs`     | `boolean`                            | `false`               | Follow documentation links                     |
| `--depth`           | `number`                             | `2`                   | Documentation scraping depth                   |
| `--config`          | `string`                             |                       | JSON config file; flags override it            |
| `-i, --interactive` | `boolean`                            | `false`               | Interactive prompts                            |
| `-w, --watch`       | `boolean`                            | `false`               | Watch a local directory                        |
| `-v, --verbose`     | `boolean`                            | `false`               | Debug logging                                  |
| `-q, --quiet`       | `boolean`                            | `false`               | Minimal output                                 |

## Library Options

```typescript
import { generateFromGithub, type GithubToMcpOptions } from '@nirholas/github-to-mcp';

const options: GithubToMcpOptions = {
  githubToken: process.env.GITHUB_TOKEN,
  sources: ['readme', 'openapi', 'code'],
  outputLanguage: 'typescript',
};

const result = await generateFromGithub('https://github.com/owner/repo', options);
```

| Property                           | Type                               | Default                         | Description                                                                                                            |
| ---------------------------------- | ---------------------------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `githubToken`                      | `string`                           | `$GITHUB_TOKEN`                 | GitHub personal access token. Raises the rate limit from 60 to 5000 requests per hour and unlocks private repositories |
| `sources`                          | `SourceType[]`                     | `['readme', 'openapi', 'code']` | `readme`, `openapi`, `graphql`, `grpc`, `code`, `mcp-introspect`, `tests`, `docs`, `examples`                          |
| `outputLanguage`                   | `'typescript' \| 'python' \| 'go'` | `'typescript'`                  | Language `result.generate()` produces                                                                                  |
| `outputFormat`                     | `'typescript' \| 'javascript'`     |                                 | Output format                                                                                                          |
| `followDocs`, `depth`              | `boolean`, `number`                |                                 | Follow documentation links, and how deep                                                                               |
| `includeExamples`, `generateTests` | `boolean`                          |                                 | Extra extraction and output options                                                                                    |
| `naming`                           | `{ prefix?, suffix?, style? }`     |                                 | Tool naming; style is `camelCase`, `snake_case`, `kebab-case` or `PascalCase`                                          |
| `cache`, `cacheDir`, `cacheTTL`    |                                    |                                 | Cache switch, directory and TTLs in seconds (`metadata`, `files`)                                                      |
| `rateLimit`                        | `{ maxRequests, perSeconds }`      |                                 | Client-side request throttle                                                                                           |
| `outputDir`, `verbose`             |                                    |                                 | Output directory and logging                                                                                           |

## Environment Variables

| Variable                                             | Description                                                                                                         |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `GITHUB_TOKEN`                                       | GitHub token for the CLI, the library and the generated servers. Without it GitHub allows 60 API requests per hour. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Optional Redis cache for the web app                                                                                |

## Rate limits

When GitHub rejects a request for rate limiting, the client throws an error that says so, includes the reset time and names `GITHUB_TOKEN` as the fix. A missing file or directory (HTTP 404) is not an error: the client treats it as absent. Any other failure (server error, network error) is raised, not hidden.

## Output

| Format       | What is written to `<dir>/<repo-name>/`                                    |
| ------------ | -------------------------------------------------------------------------- |
| `typescript` | `index.ts`, `package.json` (with `npm start`, Node >= 22.18), `README.md`  |
| `python`     | `server.py`, `requirements.txt`, `README.md`                               |
| `go`         | `main.go`, `go.mod`, `README.md` (run `go mod tidy && go build`)           |
| `json`       | `tools.json` (names, descriptions, input schemas, classification, sources) |
