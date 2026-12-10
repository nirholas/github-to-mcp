# VS Code extension: how it works

This is a map of `apps/vscode` for people changing it. What the extension does for users is in [README.md](./README.md).

## One conversion path

Every command converts a repository through `src/utils/convert-repo.ts`, which runs `StreamingGenerator` from `@nirholas/github-to-mcp`, the generator the CLI uses. Progress in the notification comes from the generator's own events (`describeEvent`); a percentage is shown only when the generator reports one, and cancelling the notification aborts the run.

The result is stored in history as a `ConversionResult` (`src/utils/types.ts`). It keeps the tools with their input schemas and the server files the core generator rendered for TypeScript (`index.ts`, `package.json`, `README.md`) and Python (`server.py`, `requirements.txt`, `README.md`). The extension writes no handler code of its own: an export is those files written to disk, so it has the same real handlers as `github-to-mcp <url>` on the command line.

Go output (`--output go`) is available from the CLI and the library only. The extension offers TypeScript and Python.

## Export and client configs

- `src/utils/file-generator.ts` writes a conversion's files into `<folder>/<owner>-<repo>/`. The folder comes from the `defaultOutputDirectory` setting, or a picker. It asks before overwriting and refuses file names that leave the folder.
- `src/utils/server-files.ts` (no `vscode` import) holds the pure parts: the folder name, which file starts the server (`index.ts` with `node`, `server.py` with `python`) and the client config JSON. Claude Desktop and Cursor both read `mcpServers`.
- After an export the folder is saved on the history entry (`exportDir`), so Copy Config and the results panel show the real path. Before an export they show `/absolute/path/to/<owner>-<repo>/index.ts` and say to replace it.
- Exported servers are not installed. TypeScript servers need `npm install` and Node 22.18 or newer; Python servers need `pip install -r requirements.txt`.
- Configure Claude Desktop exports the selected servers and adds them to `claude_desktop_config.json`. A config that exists but is not valid JSON is left untouched and the command stops.

## Layout

```
apps/vscode/src/
  extension.ts          activation, command registration, status bar around conversions
  commands/             convertFromUrl (performConversion), convertCurrentRepo, browseRegistry
                        (a short list of example repositories), configureClaudeDesktop, validate
  views/                tree views (servers, tools, history), results panel, status bar, output channel
  webviews/             conversion panel, tool details panel
  utils/                convert-repo, server-files, file-generator, storage, types
```

## Things worth knowing

- `Validate MCP Server` is a text check that the file has the SDK import, a server and the tool handlers. It does not start the server.
- The tool details panel shows a tool's definition and parameters and copies them. It does not call the tool: there is no running server for the extension to call.
- `Browse Example Repositories` is a fixed list inside the extension, not an MCP registry.
- History entries made by an older version have no server files. Exporting one asks you to convert it again.
- `package.json` and the code are kept in step by `tests/vscode-manifest.test.ts` (every command registered, every setting read).

## Develop

```bash
pnpm install
cd apps/vscode
pnpm run build       # esbuild bundle to dist/extension.js
pnpm run lint
pnpm test            # runs the vitest files for this extension from the repository root
```

Press `F5` in VS Code to start an Extension Development Host. The tests cover the pure modules and the manifest. They do not start VS Code.

## License

All rights reserved. See [LICENSE](../../LICENSE).
