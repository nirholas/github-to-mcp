/**
 * A spec generated from source code names a server only when the caller gave one. It used to
 * invent http://localhost:3000, which every consumer then sent requests to.
 */
import { describe, it, expect } from 'vitest';
import { generateOpenApiFromCode } from '../index.js';

const files = [
  {
    path: 'src/app.js',
    content: "const express = require('express');\nconst app = express();\napp.get('/widgets/:id', (req, res) => res.json({}));\n",
  },
];

describe('servers in a spec generated from code', () => {
  it('leaves servers out when no base URL or servers were given', async () => {
    const spec = await generateOpenApiFromCode(files, { title: 'Widgets' });
    expect(Object.keys(spec.paths ?? {})).toContain('/widgets/{id}');
    expect(spec.servers).toBeUndefined();
    expect(JSON.stringify(spec)).not.toContain('localhost');
  });

  it('uses the base URL the caller gave', async () => {
    const spec = await generateOpenApiFromCode(files, { baseUrl: 'https://api.acme.test' });
    expect(spec.servers).toEqual([expect.objectContaining({ url: 'https://api.acme.test' })]);
  });

  it('uses the servers the caller gave in place of the base URL', async () => {
    const spec = await generateOpenApiFromCode(files, {
      baseUrl: 'https://ignored.test',
      servers: [{ url: 'https://eu.acme.test', description: 'EU' }],
    });
    expect(spec.servers?.map(s => s.url)).toEqual(['https://eu.acme.test']);
  });
});
