import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  dts: false, // Disabled due to cross-package type conflicts
  clean: true,
  sourcemap: true,
  minify: false,
  outExtension: () => ({ js: '.mjs' }),
  // Not published to npm: inline it so `npx -y @nirholas/github-to-mcp-server` installs.
  noExternal: ['@github-to-mcp/openapi-parser'],
  banner: {
    js: '#!/usr/bin/env node',
  },
});
