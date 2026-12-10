/**
 * The request plan a converted tool carries: which host it calls and how its body is encoded.
 */
import { describe, it, expect } from 'vitest';
import { convertOpenApiToMcp } from '../index.js';

const ok = { '200': { description: 'ok' } };

async function plans(spec: Record<string, unknown>) {
  const converted = await convertOpenApiToMcp({ openapi: '3.0.3', info: { title: 't', version: '1' }, ...spec });
  return Object.fromEntries(converted.tools.map(t => [t.name, t.metadata.request!]));
}

describe('base URL of an operation', () => {
  it('prefers operation servers, then path servers, then the document servers', async () => {
    const p = await plans({
      servers: [{ url: 'https://doc.example.com/' }],
      paths: {
        '/a': { get: { operationId: 'a', responses: ok } },
        '/b': {
          servers: [{ url: 'https://path.example.com' }],
          get: { operationId: 'b', responses: ok },
          post: { operationId: 'c', servers: [{ url: 'https://op.example.com/{v}', variables: { v: { default: 'v2' } } }], responses: ok },
        },
      },
    });
    expect(p.a.baseUrl).toBe('https://doc.example.com');
    expect(p.b.baseUrl).toBe('https://path.example.com');
    expect(p.c.baseUrl).toBe('https://op.example.com/v2');
  });

  it('skips a relative server URL for the next absolute one', async () => {
    const p = await plans({
      servers: [{ url: 'https://doc.example.com' }],
      paths: { '/a': { get: { operationId: 'a', servers: [{ url: '/relative' }], responses: ok } } },
    });
    expect(p.a.baseUrl).toBe('https://doc.example.com');
  });
});

describe('request body encoding', () => {
  const body = (content: Record<string, unknown>) => ({
    servers: [{ url: 'https://x.example.com' }],
    paths: { '/f': { post: { operationId: 'f', requestBody: { content }, responses: ok } } },
  });
  const form = { schema: { type: 'object', properties: { a: { type: 'string' }, up: { type: 'string', format: 'binary' } } } };

  it('uses a URL-encoded form when that is all the operation declares, with its fields as arguments', async () => {
    const p = await plans(body({ 'application/x-www-form-urlencoded': form }));
    expect(p.f.body).toEqual({ contentType: 'application/x-www-form-urlencoded', fields: ['a', 'up'] });
  });

  it('uses multipart and records which fields are files', async () => {
    const p = await plans(body({ 'multipart/form-data': form }));
    expect(p.f.body).toEqual({ contentType: 'multipart/form-data', fields: ['a', 'up'], fileFields: ['up'] });
  });

  it('keeps JSON first, then URL-encoded, then multipart', async () => {
    expect((await plans(body({ 'multipart/form-data': form, 'application/json': form }))).f.body!.contentType).toBe('application/json');
    expect((await plans(body({ 'multipart/form-data': form, 'application/x-www-form-urlencoded': form }))).f.body!.contentType).toBe('application/x-www-form-urlencoded');
  });
});
