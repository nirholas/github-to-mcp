/**
 * @fileoverview GraphQL schema parser and tool extractor
 * @copyright Copyright (c) 2024-2026 nirholas
 * @license MIT
 */

import type {
  ExtractedTool,
  GraphQLArg,
  GraphQLCall,
  GraphQLField,
  GraphQLOperation,
  GraphQLSchema,
  GraphQLType,
} from './types';

/** How many levels of objects a generated selection set descends, the operation's own result being the first */
export const MAX_SELECTION_DEPTH = 3;

/** The most fields one object contributes to a selection set, so that a very wide type stays a readable query */
const MAX_FIELDS_PER_OBJECT = 40;

/** The most input-object levels shown in an argument's JSON schema */
const MAX_INPUT_DEPTH = 4;

const BUILTIN_SCALARS = new Set(['String', 'Int', 'Float', 'Boolean', 'ID']);

/** Scalars whose value is any JSON, which a plain `string` schema would wrongly restrict */
const FREEFORM_SCALARS = /^(JSON|JSONObject|Json|Any|Object|Map)$/;

type TypeKind = GraphQLType['kind'];

/** `[Post!]!` becomes `Post` */
function namedType(typeRef: string): string {
  return typeRef.replace(/[[\]!\s]/g, '');
}

/** Everything before a default value or a directive: the type as declared */
function declaredTypeOf(text: string): { declaredType: string; hasDefault: boolean } {
  const cut = text.search(/[=@]/);
  const declaredType = (cut === -1 ? text : text.slice(0, cut)).replace(/\s+/g, '').trim();
  return { declaredType, hasDefault: /=/.test(text.replace(/@.*$/, '')) };
}

/** A line's own text without a trailing `# comment` */
function withoutComment(line: string): string {
  return line.replace(/\s+#.*$/, '');
}

/**
 * Cut `text` where a new name begins outside brackets and strings: a field or argument can
 * start after a comma, a newline or just a space, and its type may itself hold brackets.
 *
 * @param start Matches the text from a position where a name could begin
 */
function splitAtNames(text: string, start: RegExp): string[] {
  const starts: number[] = [];
  let depth = 0;
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"') inString = !inString;
    if (inString) continue;
    if ('[({'.includes(char)) depth++;
    else if ('])}'.includes(char)) depth--;
    else if (depth === 0 && /\w/.test(char) && (i === 0 || /[\s,]/.test(text[i - 1])) && start.test(text.slice(i))) {
      starts.push(i);
    }
  }
  return starts.map((from, index) => text.slice(from, starts[index + 1] ?? text.length).replace(/,\s*$/, '').trim());
}

interface Member {
  name: string;
  description?: string;
  args: GraphQLArg[];
  type: string;
  hasDefault: boolean;
}

/**
 * Parse GraphQL schema and extract tool definitions
 */
export class GraphQLExtractor {
  /**
   * Parse a GraphQL schema string into structured format
   *
   * @param file Where the schema came from, kept on each operation so a tool can name its source
   */
  parseSchema(schemaContent: string, file?: string): GraphQLSchema {
    const schema: GraphQLSchema = {
      queries: [],
      mutations: [],
      subscriptions: [],
      types: {},
    };

    const text = this.normalize(schemaContent);

    // `schema { query: RootQuery }` renames the root types
    const roots = { query: 'Query', mutation: 'Mutation', subscription: 'Subscription' };
    const schemaBlock = text.match(/^[ \t]*schema\b[^{}]*\{([^}]*)\}/m);
    if (schemaBlock) {
      for (const [, key, value] of schemaBlock[1].matchAll(/\b(query|mutation|subscription)\s*:\s*(\w+)/g)) {
        roots[key as keyof typeof roots] = value;
      }
    }

    // Object, interface and input definitions, including `extend type Query { ... }`
    const definitions = text.matchAll(/^[ \t]*(?:extend[ \t]+)?(type|interface|input)[ \t]+(\w+)[^{}]*\{([^}]*)\}/gm);
    for (const match of definitions) {
      const [, keyword, typeName, block] = match;

      if (keyword === 'type' && typeName === roots.query) {
        schema.queries.push(...this.parseOperations(block, file));
      } else if (keyword === 'type' && typeName === roots.mutation) {
        schema.mutations.push(...this.parseOperations(block, file));
      } else if (keyword === 'type' && typeName === roots.subscription) {
        schema.subscriptions.push(...this.parseOperations(block, file));
      } else {
        const kind: TypeKind = keyword === 'type' ? 'object' : (keyword as 'interface' | 'input');
        const fields = this.parseFields(block);
        const existing = schema.types[typeName];
        schema.types[typeName] = existing
          ? { ...existing, fields: [...(existing.fields || []), ...fields] }
          : { name: typeName, kind, fields };
      }
    }

    // Enums
    for (const match of text.matchAll(/^[ \t]*(?:extend[ \t]+)?enum[ \t]+(\w+)[^{}]*\{([^}]*)\}/gm)) {
      const values = match[2]
        .split('\n')
        .map(line => withoutComment(line).trim())
        .filter(line => line && !line.startsWith('#') && !line.startsWith('"'))
        .map(line => line.match(/^\w+/)?.[0] ?? '')
        .filter(Boolean);
      schema.types[match[1]] = { name: match[1], kind: 'enum', values };
    }

    // Unions: `union SearchResult = User | Post`, also across lines
    for (const match of text.matchAll(/^[ \t]*(?:extend[ \t]+)?union[ \t]+(\w+)[^=\n]*=\s*\|?\s*(\w+(?:\s*\|\s*\w+)*)/gm)) {
      schema.types[match[1]] = {
        name: match[1],
        kind: 'union',
        members: match[2].split('|').map(member => member.trim()).filter(Boolean),
      };
    }

    // Custom scalars
    for (const match of text.matchAll(/^[ \t]*(?:extend[ \t]+)?scalar[ \t]+(\w+)/gm)) {
      schema.types[match[1]] = { name: match[1], kind: 'scalar' };
    }

    return schema;
  }

  /**
   * Put the documents of several schema files together, so that a type declared in one file
   * resolves for an operation declared in another.
   */
  mergeSchemas(schemas: GraphQLSchema[]): GraphQLSchema {
    const merged: GraphQLSchema = { queries: [], mutations: [], subscriptions: [], types: {} };
    for (const schema of schemas) {
      merged.queries.push(...schema.queries);
      merged.mutations.push(...schema.mutations);
      merged.subscriptions.push(...schema.subscriptions);
      for (const [name, type] of Object.entries(schema.types)) {
        const existing = merged.types[name];
        merged.types[name] = existing && existing.fields && type.fields
          ? { ...existing, fields: [...existing.fields, ...type.fields] }
          : type;
      }
    }
    return merged;
  }

  /**
   * Block descriptions (`"""..."""`) become one `#` line, so that every later step reads
   * a description the same way whichever style the schema used.
   */
  private normalize(content: string): string {
    return content.replace(/"""([\s\S]*?)"""/g, (_, body: string) => `\n# ${body.replace(/\s+/g, ' ').trim()}\n`);
  }

  /**
   * Split a type's body into members (`name(args): Type`), joining lines while an argument list is open.
   */
  private parseMembers(block: string): Member[] {
    const members: Member[] = [];
    let current = '';
    let depth = 0;
    let description = '';

    for (const rawLine of block.split('\n')) {
      const trimmed = rawLine.trim();
      if (!trimmed) continue;

      // A description line before a member, or inside an open argument list
      if (trimmed.startsWith('#') || trimmed.startsWith('"')) {
        if (!current) description = trimmed.replace(/^[#"]+\s*/, '').replace(/"+$/, '').trim();
        continue;
      }

      current += ' ' + withoutComment(trimmed);
      for (const char of trimmed) {
        if (char === '(') depth++;
        if (char === ')') depth--;
      }
      if (depth > 0) continue;

      // One line can hold several members: `type Order { id: ID! total: Float! }`
      for (const text of splitAtNames(current, /^\w+\s*[(:]/)) {
        const member = this.parseMember(text);
        if (member) {
          members.push({ ...member, description: description || undefined });
          description = '';
        }
      }
      current = '';
      depth = 0;
    }

    return members;
  }

  /** `name(a: Int!, b: [ID!]): Type @directive` */
  private parseMember(text: string): Omit<Member, 'description'> | null {
    const head = text.match(/^(\w+)\s*/);
    if (!head) return null;
    let rest = text.slice(head[0].length);

    let args: GraphQLArg[] = [];
    if (rest.startsWith('(')) {
      let depth = 0;
      let close = -1;
      for (let i = 0; i < rest.length; i++) {
        if (rest[i] === '(') depth++;
        if (rest[i] === ')' && --depth === 0) {
          close = i;
          break;
        }
      }
      if (close === -1) return null;
      args = this.parseArgsContent(rest.slice(1, close));
      rest = rest.slice(close + 1).trim();
    }

    if (!rest.startsWith(':')) return null;
    const { declaredType, hasDefault } = declaredTypeOf(rest.slice(1).trim());
    if (!declaredType) return null;
    return { name: head[1], args, type: declaredType, hasDefault };
  }

  /**
   * Parse operations from a Query/Mutation block
   */
  private parseOperations(block: string, file?: string): GraphQLOperation[] {
    return this.parseMembers(block).map(member => ({
      name: member.name,
      description: member.description || `GraphQL ${member.name} operation`,
      args: member.args,
      returnType: member.type,
      file,
    }));
  }

  /**
   * Parse args content (already stripped of its parentheses). Arguments are separated by commas
   * or only by whitespace, so each one starts at a `name:` found outside brackets.
   */
  private parseArgsContent(content: string): GraphQLArg[] {
    const args: GraphQLArg[] = [];
    for (const segment of splitAtNames(content, /^\w+\s*:/)) {
      const match = segment.match(/^(\w+)\s*:\s*([\s\S]+)$/);
      if (!match) continue;
      const { declaredType, hasDefault } = declaredTypeOf(match[2].trim());
      if (!declaredType) continue;
      args.push({
        name: match[1],
        type: namedType(declaredType),
        declaredType,
        required: declaredType.endsWith('!') && !hasDefault,
      });
    }
    return args;
  }

  /**
   * Parse fields from a type block
   */
  private parseFields(block: string): GraphQLField[] {
    return this.parseMembers(block).map(member => ({
      name: member.name,
      type: member.type,
      description: member.description,
      args: member.args.length > 0 ? member.args : undefined,
      hasDefault: member.hasDefault || undefined,
    }));
  }

  /**
   * Convert GraphQL schema to MCP tools
   *
   * @param endpoint The endpoint the repository states, or undefined when it does not state one.
   *   Tools are built either way: the generated server reads `GRAPHQL_ENDPOINT` when it runs.
   */
  schemaToTools(schema: GraphQLSchema, endpoint: string | undefined, owner: string, repo: string): ExtractedTool[] {
    const tools: ExtractedTool[] = [];

    for (const query of schema.queries) {
      tools.push(this.operationToTool(schema, query, 'query', endpoint, owner, repo));
    }

    for (const mutation of schema.mutations) {
      tools.push(this.operationToTool(schema, mutation, 'mutation', endpoint, owner, repo));
    }

    return tools;
  }

  /** What kind of type a name is, or undefined when the schema does not define it */
  private kindOf(schema: GraphQLSchema, name: string): TypeKind | undefined {
    if (BUILTIN_SCALARS.has(name)) return 'scalar';
    return schema.types[name]?.kind;
  }

  /**
   * Convert a single GraphQL operation to an MCP tool.
   * A tool whose argument or result type the schema does not define is returned without a
   * request, with the reason in `unavailable`: a guessed query would be rejected by the server.
   */
  private operationToTool(
    schema: GraphQLSchema,
    op: GraphQLOperation,
    opType: 'query' | 'mutation',
    endpoint: string | undefined,
    owner: string,
    repo: string
  ): ExtractedTool {
    const properties: Record<string, unknown> = {};
    const required: string[] = [];

    for (const arg of op.args) {
      properties[arg.name] = {
        ...this.typeToJsonSchema(schema, arg.declaredType, 0),
        description: arg.description || `${arg.name}: ${arg.declaredType}`,
      };
      if (arg.required) required.push(arg.name);
    }

    const tool: ExtractedTool = {
      name: `graphql_${op.name}`,
      description: op.description || `GraphQL ${opType}: ${op.name}`,
      inputSchema: { type: 'object', properties, required },
      source: { type: 'graphql', file: op.file || 'schema.graphql' },
    };

    const undefinedArg = op.args.find(arg => !this.kindOf(schema, arg.type));
    if (undefinedArg) {
      tool.unavailable = `the argument ${undefinedArg.name} has the type ${undefinedArg.type}, which no schema file in the repository defines`;
      return tool;
    }

    const resultType = namedType(op.returnType);
    const resultKind = this.kindOf(schema, resultType);
    if (!resultKind) {
      tool.unavailable = `its result type ${resultType} is not defined in any schema file in the repository, so no selection of fields can be built`;
      return tool;
    }

    const selection = this.isComposite(resultKind) ? this.buildSelection(schema, resultType, 1, [resultType]) : '';
    const variableDefinitions = op.args.map(arg => `$${arg.name}: ${arg.declaredType}`).join(', ');
    const fieldArguments = op.args.map(arg => `${arg.name}: $${arg.name}`).join(', ');
    const call: GraphQLCall = {
      operation: opType,
      query:
        `${opType} ${op.name}${variableDefinitions ? `(${variableDefinitions})` : ''} ` +
        `{ ${op.name}${fieldArguments ? `(${fieldArguments})` : ''}${selection ? ` ${selection}` : ''} }`,
      variables: op.args.map(arg => arg.name),
      endpoint,
    };

    tool.graphql = call;
    tool.handler = tool.name;
    tool.implementation = `async function ${tool.name}(args: Record<string, unknown> = {}) {
  return await callGraphql(${JSON.stringify(call, null, 2).replace(/\n/g, '\n  ')}, args);
}`;
    return tool;
  }

  private isComposite(kind: TypeKind): boolean {
    return kind === 'object' || kind === 'interface' || kind === 'union';
  }

  /**
   * The selection set for a result type: the scalar and enum fields of the object, and the same
   * for the objects it links to, down to MAX_SELECTION_DEPTH levels. A type is never entered
   * again while it is already being expanded, so a cycle (User, Post, User) ends where it began.
   * Fields that need an argument value are left out, since there is none to send.
   *
   * @param level 1 for the operation's own result
   */
  private buildSelection(schema: GraphQLSchema, typeName: string, level: number, path: string[]): string {
    const type = schema.types[typeName];
    if (!type) return '';

    if (type.kind === 'union') {
      const fragments = (type.members || [])
        .filter(member => schema.types[member]?.kind === 'object')
        .slice(0, 10)
        .map(member => {
          const body = this.buildSelection(schema, member, level, path);
          return body ? `... on ${member} ${body}` : '';
        })
        .filter(Boolean);
      return `{ __typename${fragments.length ? ' ' + fragments.join(' ') : ''} }`;
    }

    const leaves: string[] = [];
    const links: string[] = [];
    for (const field of type.fields || []) {
      if (leaves.length + links.length >= MAX_FIELDS_PER_OBJECT) break;
      if ((field.args || []).some(arg => arg.required)) continue;

      const target = namedType(field.type);
      const kind = this.kindOf(schema, target);
      if (!kind || kind === 'input') continue;

      if (!this.isComposite(kind)) {
        leaves.push(field.name);
      } else if (level < MAX_SELECTION_DEPTH && !path.includes(target)) {
        const nested = this.buildSelection(schema, target, level + 1, [...path, target]);
        if (nested) links.push(`${field.name} ${nested}`);
      }
    }

    const fields = [...leaves, ...links];
    return `{ ${fields.length ? fields.join(' ') : '__typename'} }`;
  }

  /**
   * The JSON schema of a declared GraphQL type: lists become arrays, enums list their values,
   * and input objects describe their fields.
   */
  private typeToJsonSchema(schema: GraphQLSchema, declaredType: string, depth: number): Record<string, unknown> {
    const type = declaredType.trim().replace(/!$/, '');
    if (type.startsWith('[')) {
      return { type: 'array', items: this.typeToJsonSchema(schema, type.slice(1, type.lastIndexOf(']')), depth) };
    }

    switch (type) {
      case 'String':
      case 'ID':
        return { type: 'string' };
      case 'Int':
        return { type: 'integer' };
      case 'Float':
        return { type: 'number' };
      case 'Boolean':
        return { type: 'boolean' };
    }

    const known = schema.types[type];
    if (known?.kind === 'enum') return { type: 'string', enum: known.values };
    if (known?.kind === 'input') {
      if (depth >= MAX_INPUT_DEPTH) return { type: 'object' };
      const properties: Record<string, unknown> = {};
      const required: string[] = [];
      for (const field of known.fields || []) {
        properties[field.name] = this.typeToJsonSchema(schema, field.type, depth + 1);
        if (field.type.endsWith('!') && !field.hasDefault) required.push(field.name);
      }
      return { type: 'object', properties, ...(required.length ? { required } : {}) };
    }
    return FREEFORM_SCALARS.test(type) ? {} : { type: 'string' };
  }
}
