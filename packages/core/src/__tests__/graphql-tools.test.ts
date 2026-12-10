/**
 * GraphQL tools must send a query the server accepts, to an endpoint the repository states.
 * They used to send `{ name { __typename } }` to `https://api.github.com/repos/<owner>/<repo>/graphql`,
 * an address nobody ever stated. Every generated document is checked here against the schema it came from.
 */
import { describe, it, expect } from 'vitest';
import { buildSchema, parse, validate } from 'graphql';
import { GraphQLExtractor } from '../graphql-extractor';
import { findGraphqlEndpoint } from '../graphql-endpoint';
import { extractGraphqlTools, type GraphqlRepoReader } from '../graphql-source';
import { partitionCallable } from '../callable';
import { GithubToMcpGenerator } from '../index';
import { SDL } from './graphql-fixture';

const extractor = new GraphQLExtractor();
const toolsFor = (sdl: string, endpoint?: string) =>
  extractor.schemaToTools(extractor.parseSchema(sdl), endpoint, 'acme', 'shop');
const tool = (name: string, sdl = SDL) => toolsFor(sdl).find(t => t.name === name)!;

describe('the query each tool sends', () => {
  it('selects real fields of the result type instead of __typename', () => {
    expect(tool('graphql_user').graphql!.query).toBe(
      'query user($id: ID!) { user(id: $id) { id name role posts { id title comments { id body } } } }'
    );
  });

  it('is accepted by the schema it was built from, for every query and mutation', () => {
    const schema = buildSchema(SDL);
    for (const t of toolsFor(SDL)) {
      expect(t.graphql, t.name).toBeDefined();
      const document = parse(t.graphql!.query);
      expect(validate(schema, document).map(e => e.message), t.name).toEqual([]);
    }
  });

  it('declares each variable with the type the schema declares, lists and non-null markers included', () => {
    expect(tool('graphql_users').graphql!.query).toContain('$ids: [ID!]!, $role: Role, $limit: Int');
    expect(tool('graphql_createUser').graphql!.query).toContain('$input: CreateUserInput!');
  });

  it('passes every argument as a variable, never inline', () => {
    const users = tool('graphql_users').graphql!;
    expect(users.variables).toEqual(['ids', 'role', 'limit']);
    expect(users.query).toContain('users(ids: $ids, role: $role, limit: $limit)');
  });

  it('stops where a type would repeat, and stays within three levels of objects', () => {
    const query = tool('graphql_user').graphql!.query;
    // posts.author would be User again, comments.post would be Post again, and reactions is a fourth level
    expect(query).not.toContain('author');
    expect(query).not.toContain('reactions');
    expect(query).not.toContain('friends');
  });

  it('leaves out fields that need an argument value it does not have', () => {
    expect(tool('graphql_user').graphql!.query).not.toContain('friends');
    expect(tool('graphql_user').graphql!.query).toContain('posts');
  });

  it('sends no selection set for a scalar result', () => {
    expect(tool('graphql_version').graphql!.query).toBe('query version { version }');
    expect(tool('graphql_deleteUser').graphql!.query).toBe('mutation deleteUser($id: ID!) { deleteUser(id: $id) }');
  });

  it('selects the member types of a union', () => {
    const query = tool('graphql_search').graphql!.query;
    expect(query).toContain('__typename');
    expect(query).toContain('... on User { id name');
    expect(query).toContain('... on Post { id title');
  });

  it('selects the fields of an interface and the leaves of a custom scalar', () => {
    expect(tool('graphql_nodes').graphql!.query).toContain('nodes(filter: $filter) { id }');
    expect(tool('graphql_stats').graphql!.query).toBe('query stats { stats { total updatedAt } }');
  });

  it('honours a renamed root type and an extended one', () => {
    const tools = toolsFor(`
      schema { query: Root }
      type Root { a: String }
      extend type Root { b: Int }
    `);
    expect(tools.map(t => t.name)).toEqual(['graphql_a', 'graphql_b']);
  });

  it('reads descriptions written as block strings, and arguments separated only by newlines', () => {
    const [t] = toolsFor(`
      type Query {
        """
        Find things
        in bulk
        """
        things(
          first: Int
          after: String
          "sort order"
          order: [String!] = ["id"]
        ): [Thing!]!
      }
      type Thing { id: ID! }
    `);
    expect(t.description).toBe('Find things in bulk');
    expect(t.graphql!.variables).toEqual(['first', 'after', 'order']);
    expect(t.graphql!.query).toContain('$order: [String!]');
  });
});

describe('the arguments a tool asks for', () => {
  it('describes lists, enums and input objects, not a bare string', () => {
    const { properties, required } = tool('graphql_createUser').inputSchema;
    expect(required).toEqual(['input']);
    expect(properties.input.type).toBe('object');
    expect(properties.input.required).toEqual(['name']);
    expect(properties.input.properties.role).toEqual({ type: 'string', enum: ['ADMIN', 'USER'] });
    expect(properties.input.properties.tags).toEqual({ type: 'array', items: { type: 'string' } });
    expect(properties.input.properties.address.properties.street).toEqual({ type: 'string' });
  });

  it('requires an argument only when it is non-null and has no default', () => {
    const users = tool('graphql_users').inputSchema;
    expect(users.required).toEqual(['ids']);
    expect(users.properties.ids).toMatchObject({ type: 'array', items: { type: 'string' } });
    expect(users.properties.limit.type).toBe('integer');
  });
});

describe('a tool the schema cannot support', () => {
  it('is reported with the type it could not resolve, not given a guessed query', () => {
    const [t] = toolsFor('type Query { orders: [Order!]! }');
    expect(t.graphql).toBeUndefined();
    expect(t.unavailable).toContain('Order');
    const { callable, skipped } = partitionCallable([t]);
    expect(callable).toEqual([]);
    expect(skipped[0].detail).toContain('Order');
  });

  it('is reported for an argument of a type no schema file defines', () => {
    const [t] = toolsFor('type Query { orders(by: OrderBy!): String }');
    expect(t.graphql).toBeUndefined();
    expect(t.unavailable).toContain('OrderBy');
  });

  it('resolves types across schema files', async () => {
    const reader = fakeRepo({
      files: {
        'schema/query.graphql': 'type Query { order(id: ID!): Order }',
        'schema/types.graphql': 'type Order { id: ID! total: Float! }',
      },
    });
    const tools = await extractGraphqlTools(reader, extractor, 'acme', 'shop');
    expect(tools[0].graphql!.query).toBe('query order($id: ID!) { order(id: $id) { id total } }');
    expect(tools[0].source.file).toBe('schema/query.graphql');
  });
});

describe('the endpoint a repository states', () => {
  const found = (files: Parameters<typeof findGraphqlEndpoint>[0]) => findGraphqlEndpoint(files);
  const none = { config: [], schemas: [], readme: null };

  it('is read from a GraphQL config file', () => {
    expect(
      found({ ...none, config: [{ path: '.graphqlrc.yml', content: 'schema: https://api.shop.test/v2/gql\ndocuments: src/**/*.graphql' }] })
    ).toEqual({ url: 'https://api.shop.test/v2/gql', file: '.graphqlrc.yml' });
  });

  it('is read from a codegen file, including a list of schemas', () => {
    expect(
      found({ ...none, config: [{ path: 'codegen.yml', content: 'overwrite: true\nschema:\n  - https://api.shop.test/graphql\ngenerates:\n  src/types.ts:\n    plugins: [typescript]' }] })?.url
    ).toBe('https://api.shop.test/graphql');
  });

  it('is read from a comment in the schema', () => {
    expect(
      found({ ...none, schemas: [{ path: 'schema.graphql', content: '# GraphQL endpoint: https://shop.test/api/graphql\ntype Query { a: Int }' }] })
    ).toEqual({ url: 'https://shop.test/api/graphql', file: 'schema.graphql' });
  });

  it('is read from the README when a URL there names graphql', () => {
    expect(
      found({ ...none, readme: { path: 'README.md', content: 'Send queries with POST to https://graphql.shop.test/.' } })?.url
    ).toBe('https://graphql.shop.test/');
  });

  it('prefers configuration over the schema and the schema over the README', () => {
    const files = {
      config: [{ path: '.graphqlrc.json', content: '{"schema": "https://config.test/graphql"}' }],
      schemas: [{ path: 's.graphql', content: '# GraphQL: https://schema.test/graphql' }],
      readme: { path: 'README.md', content: 'GraphQL endpoint https://readme.test/graphql' },
    };
    expect(found(files)?.url).toBe('https://config.test/graphql');
    expect(found({ ...files, config: [] })?.url).toBe('https://schema.test/graphql');
    expect(found({ ...files, config: [], schemas: [] })?.url).toBe('https://readme.test/graphql');
  });

  it('is an address on the developer machine only when nothing else is stated', () => {
    const readme = { path: 'README.md', content: 'Run `npm start`, then open http://localhost:4000/graphql\nProduction: https://api.shop.test/graphql' };
    expect(found({ ...none, readme })?.url).toBe('https://api.shop.test/graphql');
    expect(found({ ...none, readme: { path: 'README.md', content: 'Open http://localhost:4000/graphql' } })?.url).toBe('http://localhost:4000/graphql');
  });

  it('is never a documentation link or a placeholder host', () => {
    const readme = {
      path: 'README.md',
      content: [
        'See https://graphql.org/learn/ and https://spec.graphql.org/draft/.',
        'Built on https://github.com/graphql/graphql-js and https://www.npmjs.com/package/graphql.',
        'POST your queries to https://api.example.com/graphql or https://your-domain.com/graphql',
        '![badge](https://img.shields.io/badge/graphql-yes-pink.svg)',
      ].join('\n'),
    };
    expect(found({ ...none, readme })).toBeUndefined();
  });

  it('is undefined when the repository states none', () => {
    expect(found({ ...none, schemas: [{ path: 's.graphql', content: 'type Query { a: Int }' }], readme: { path: 'README.md', content: '# Shop' } })).toBeUndefined();
  });
});

describe('extracting from a repository', () => {
  it('uses the stated endpoint and never an invented GitHub address', async () => {
    const reader = fakeRepo({
      files: { 'schema.graphql': 'type Query { a: String }' },
      readme: 'The API is at https://api.shop.test/graphql',
    });
    const [t] = await extractGraphqlTools(reader, extractor, 'acme', 'shop');
    expect(t.graphql!.endpoint).toBe('https://api.shop.test/graphql');
    expect(JSON.stringify(t)).not.toContain('api.github.com');
  });

  it('reads the endpoint from a root config file', async () => {
    const reader = fakeRepo({
      files: { 'schema.graphql': 'type Query { a: String }' },
      root: { '.graphqlrc.json': '{"schema":"https://cfg.shop.test/graphql"}' },
    });
    const [t] = await extractGraphqlTools(reader, extractor, 'acme', 'shop');
    expect(t.graphql!.endpoint).toBe('https://cfg.shop.test/graphql');
  });

  it('still builds the tools when the repository states no endpoint: the server reads GRAPHQL_ENDPOINT', async () => {
    const reader = fakeRepo({ files: { 'schema.graphql': 'type Query { a: String }' }, readme: '# Shop' });
    const [t] = await extractGraphqlTools(reader, extractor, 'acme', 'shop');
    expect(t.graphql).toBeDefined();
    expect(t.graphql!.endpoint).toBeUndefined();
    expect(t.implementation).toContain('callGraphql(');
  });

  it('finds no tools in a repository without schema files', async () => {
    expect(await extractGraphqlTools(fakeRepo({ files: {} }), extractor, 'acme', 'shop')).toEqual([]);
  });
});

/** A repository held in memory, standing in for the GitHub API the real client calls */
function fakeRepo(repo: { files: Record<string, string>; readme?: string; root?: Record<string, string> }): GraphqlRepoReader {
  const all = { ...repo.files, ...repo.root };
  return {
    async searchFiles(_o, _r, pattern) {
      return Object.entries(repo.files)
        .filter(([path]) => pattern.test(path))
        .map(([path, content]) => ({ path, content }));
    },
    async getReadme() {
      return repo.readme ?? null;
    },
    async listDirectory() {
      return Object.keys(repo.root ?? {}).map(path => ({ path, type: 'file' }));
    },
    async getFileContent(_o, _r, path) {
      return path in all ? { path, content: all[path] } : null;
    },
  };
}

describe('the README of the generated server', () => {
  const readme = (endpoint?: string) =>
    (new GithubToMcpGenerator() as unknown as { generateReadme(tools: unknown[], name: string): string }).generateReadme(
      toolsFor('type Query { a: String }', endpoint),
      'shop'
    );

  it('names the stated endpoint and the variables that change it', () => {
    const text = readme('https://api.shop.test/graphql');
    expect(text).toContain('`https://api.shop.test/graphql`');
    expect(text).toContain('GRAPHQL_ENDPOINT');
    expect(text).toContain('GRAPHQL_TOKEN');
    expect(text).not.toContain('required for the tools');
  });

  it('says the endpoint is required when the repository states none', () => {
    const text = readme();
    expect(text).toContain('the repository states none');
    expect(text).toContain('required for the tools whose repository names none');
  });
});
