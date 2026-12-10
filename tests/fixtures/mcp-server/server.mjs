// A small real MCP server for tests: `node server.mjs` speaks stdio, `node server.mjs --http <port>`
// speaks streamable HTTP. It is a fixture for the playground session manager, which must talk to a
// real server over the real protocol.
import { createServer } from 'node:http';

const sdk = '../../../apps/web/node_modules/@modelcontextprotocol/sdk/dist/esm/';
const { Server } = await import(new URL(`${sdk}server/index.js`, import.meta.url));
const { StdioServerTransport } = await import(new URL(`${sdk}server/stdio.js`, import.meta.url));
const { StreamableHTTPServerTransport } = await import(new URL(`${sdk}server/streamableHttp.js`, import.meta.url));
const types = await import(new URL(`${sdk}types.js`, import.meta.url));

function build() {
  const server = new Server(
    { name: 'fixture-server', version: '2.3.4' },
    { capabilities: { tools: {}, resources: {}, prompts: {} } }
  );

  server.setRequestHandler(types.ListToolsRequestSchema, async () => ({
    tools: [
      {
        name: 'add',
        description: 'Adds two numbers',
        inputSchema: {
          type: 'object',
          properties: { a: { type: 'number' }, b: { type: 'number' } },
          required: ['a', 'b'],
        },
      },
      {
        name: 'shout',
        description: 'Upper-cases text and writes a line to stderr',
        inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
      },
      { name: 'fail', description: 'Always reports an error result', inputSchema: { type: 'object' } },
    ],
  }));

  server.setRequestHandler(types.CallToolRequestSchema, async (req) => {
    const { name, arguments: args = {} } = req.params;
    if (name === 'add') return { content: [{ type: 'text', text: String(args.a + args.b) }] };
    if (name === 'shout') {
      console.error(`shouting ${args.text}`);
      return { content: [{ type: 'text', text: String(args.text).toUpperCase() }] };
    }
    if (name === 'fail') return { isError: true, content: [{ type: 'text', text: 'nope' }] };
    throw new Error(`unknown tool ${name}`);
  });

  server.setRequestHandler(types.ListResourcesRequestSchema, async () => ({
    resources: [{ uri: 'test://greeting', name: 'greeting', mimeType: 'text/plain', description: 'A greeting' }],
  }));
  server.setRequestHandler(types.ListResourceTemplatesRequestSchema, async () => ({
    resourceTemplates: [{ uriTemplate: 'test://items/{id}', name: 'item' }],
  }));
  server.setRequestHandler(types.ReadResourceRequestSchema, async (req) => {
    const { uri } = req.params;
    if (uri === 'test://greeting') return { contents: [{ uri, mimeType: 'text/plain', text: 'hello from the fixture' }] };
    const item = uri.match(/^test:\/\/items\/(.+)$/);
    if (item) return { contents: [{ uri, mimeType: 'text/plain', text: `item ${item[1]}` }] };
    throw new Error(`no resource ${uri}`);
  });

  server.setRequestHandler(types.ListPromptsRequestSchema, async () => ({
    prompts: [
      { name: 'greet', description: 'Greets someone', arguments: [{ name: 'name', required: true }] },
    ],
  }));
  server.setRequestHandler(types.GetPromptRequestSchema, async (req) => ({
    description: 'Greets someone',
    messages: [{ role: 'user', content: { type: 'text', text: `Say hello to ${req.params.arguments?.name}` } }],
  }));

  return server;
}

const httpAt = process.argv.indexOf('--http');
if (httpAt === -1) {
  await build().connect(new StdioServerTransport());
} else {
  const port = Number(process.argv[httpAt + 1]);
  const http = createServer(async (req, res) => {
    if (req.method !== 'POST') {
      res.writeHead(405).end();
      return;
    }
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    const server = build();
    res.on('close', () => {
      transport.close();
      server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, body);
  });
  http.listen(port, '127.0.0.1', () => console.log(`listening ${port}`));
}
