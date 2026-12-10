# Configuration

Customize how GitHub to MCP generates your MCP servers.

## CLI Options

```bash
github-to-mcp [options] <urls...>
```

| Option                  | Description                                     | Default               |
| ----------------------- | ----------------------------------------------- | --------------------- |
| `-o, --output <format>` | Output format: `typescript`, `json`, `python` or `go` | `typescript`          |
| `-d, --dir <path>`      | Parent output directory (`<dir>/<repo-name>/`)  | `./mcp-tools`         |
| `--sources <types>`     | Comma-separated extraction sources              | `readme,openapi,code` |
| `--token <token>`       | GitHub personal access token                    | `$GITHUB_TOKEN`       |
| `-v, --verbose`         | Debug logging                                   | `false`               |
| `-h, --help`            | Show help                                       |                       |

The full option list is on the [CLI reference](../cli/generate.md) and [Configuration Options](../reference/config.md) pages.

### Examples

Generate into a specific directory:

```bash
github-to-mcp https://github.com/owner/repo --dir ./my-mcp-server
```

Generate a Python server instead of TypeScript:

```bash
github-to-mcp https://github.com/owner/repo -o python
```

Only use the OpenAPI and README sources:

```bash
github-to-mcp https://github.com/owner/repo --sources openapi,readme
```

---

## Programmatic Options

```typescript
import { generateFromGithub } from '@nirholas/github-to-mcp';

const result = await generateFromGithub('https://github.com/owner/repo', {
  githubToken: process.env.GITHUB_TOKEN,
  sources: ['readme', 'openapi', 'code'],
  outputLanguage: 'typescript',
});

await result.save('./my-mcp-server');
```

See [Configuration Options](../reference/config.md) for every property.

---

## Environment Variables

| Variable       | Description                                                                                  | Required            |
| -------------- | -------------------------------------------------------------------------------------------- | ------------------- |
| `GITHUB_TOKEN` | GitHub personal access token (60 to 5000 requests per hour; needed for private repositories) | No, but recommended |

```bash
export GITHUB_TOKEN=ghp_xxxxxxxxxxxxx
```

---

## Output

A TypeScript conversion writes `<dir>/<repo-name>/` containing `index.ts`, `package.json` and `README.md`. Install and run it with `npm install && npm start` (Node.js 22.18 or newer). Python output is `server.py`, `requirements.txt` and `README.md`; Go output is `main.go`, `go.mod` and `README.md` (run `go mod tidy && go build`); JSON output is `tools.json`.
