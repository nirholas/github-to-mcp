/**
 * @fileoverview Turns HTTP requests shown in README code blocks (curl, fetch, axios) into tools
 * @copyright Copyright (c) 2024-2026 nirholas
 * @license MIT
 */

import type { HttpCall } from './types';

/** A request a README shows, ready to be registered as a tool */
export interface HttpExampleTool {
  name: string;
  description: string;
  inputSchema: { type: 'object'; properties: Record<string, any>; required: string[] };
  http: HttpCall;
}

/** A variable or environment variable the example refers to rather than a literal value */
class Ref {
  constructor(readonly name: string) {}
}

/** Literal text mixed with references, for example a template string or `Bearer $TOKEN` */
class Template {
  constructor(readonly parts: Array<string | Ref>) {}
}

/** `JSON.stringify(value)` */
class JsonOf {
  constructor(readonly value: unknown) {}
}

/** `new URLSearchParams(value)` */
class FormOf {
  constructor(readonly value: unknown) {}
}

type Value = string | number | boolean | null | undefined | Value[] | { [key: string]: Value } | Ref | Template | JsonOf | FormOf;

interface RawRequest {
  method: string;
  url: Array<string | Ref>;
  headers: Array<[string, Array<string | Ref>]>;
  /** Present when the example sends a body */
  body?: { kind: 'json' | 'form' | 'multipart'; value: Value; fileFields?: string[] };
  /** The example authenticates with a user name and password */
  basicAuth?: boolean;
  /** Extra query string pairs, as axios `params` or curl `-G` data */
  query?: Record<string, Value>;
}

const SHELL_LANGS = new Set(['', 'bash', 'sh', 'shell', 'zsh', 'console', 'curl', 'terminal', 'shell-session', 'sh-session']);
const SCRIPT_LANGS = new Set(['javascript', 'typescript', 'js', 'ts', 'jsx', 'tsx', 'mjs', 'cjs', 'node']);
const SECRET_HEADER = /key|token|auth|secret|cookie|signature/i;

/**
 * Find the HTTP requests a README code block shows, and describe each as a tool.
 * Requests that are only sketched (the URL is a variable, the body is read from a file,
 * the object contains a spread) are left out: a tool needs a request the server can really make.
 */
export function parseHttpExamples(code: string, lang: string, heading: string): HttpExampleTool[] {
  const language = (lang || '').toLowerCase();
  let requests: RawRequest[] = [];
  if (SHELL_LANGS.has(language) && /\bcurl\b/.test(code)) requests = parseCurl(code);
  else if (SCRIPT_LANGS.has(language)) requests = parseScript(code);

  const tools: HttpExampleTool[] = [];
  const names = new Set<string>();
  for (const request of requests) {
    const tool = buildTool(request, heading);
    if (tool && !names.has(tool.name)) {
      names.add(tool.name);
      tools.push(tool);
    }
  }
  return tools;
}

/* ------------------------------------------------------------------ curl */

const CURL_FLAGS_WITH_VALUE = new Set([
  '-o', '--output', '-m', '--max-time', '--connect-timeout', '-w', '--write-out', '--retry', '-e', '--referer',
  '-T', '--upload-file', '--proxy', '-x', '--cacert', '--cert', '--key', '-K', '--config', '--resolve', '-b', '--cookie',
  '-c', '--cookie-jar', '--retry-delay', '--max-redirs', '--limit-rate', '-Y', '--speed-limit', '--interface',
]);

interface ShellToken {
  text: string;
  /** Characters of `text` that came from outside single quotes, where a shell expands `$NAME` */
  expands: boolean;
}

function tokenize(line: string): ShellToken[] {
  const tokens: ShellToken[] = [];
  let i = 0;
  while (i < line.length) {
    while (i < line.length && /\s/.test(line[i])) i++;
    if (i >= line.length) break;
    let text = '';
    let expands = false;
    let started = false;
    while (i < line.length && !/\s/.test(line[i])) {
      const ch = line[i];
      started = true;
      if (ch === "'") {
        const end = line.indexOf("'", i + 1);
        if (end < 0) { text += line.slice(i + 1); i = line.length; break; }
        text += line.slice(i + 1, end);
        i = end + 1;
      } else if (ch === '"') {
        i++;
        while (i < line.length && line[i] !== '"') {
          if (line[i] === '\\' && i + 1 < line.length && /["\\$`]/.test(line[i + 1])) {
            text += line[i + 1];
            i += 2;
          } else {
            if (line[i] === '$') expands = true;
            text += line[i++];
          }
        }
        i++;
      } else if (ch === '\\' && i + 1 < line.length) {
        text += line[i + 1];
        i += 2;
      } else {
        if (ch === '$') expands = true;
        text += ch;
        i++;
      }
    }
    if (started) tokens.push({ text, expands });
  }
  return tokens;
}

/** Split text on shell variables: `Bearer $TOKEN` becomes `['Bearer ', Ref(TOKEN)]` */
function withShellRefs(token: ShellToken): Array<string | Ref> {
  if (!token.expands) return [token.text];
  const parts: Array<string | Ref> = [];
  let last = 0;
  for (const match of token.text.matchAll(/\$\{(\w+)\}|\$(\w+)/g)) {
    if (match.index! > last) parts.push(token.text.slice(last, match.index));
    parts.push(new Ref(match[1] || match[2]));
    last = match.index! + match[0].length;
  }
  if (last < token.text.length) parts.push(token.text.slice(last));
  return parts;
}

function plainText(parts: Array<string | Ref>): string {
  return parts.map(part => (part instanceof Ref ? `$${part.name}` : part)).join('');
}

function parseCurl(code: string): RawRequest[] {
  const lines = code.replace(/\\\r?\n/g, ' ').split(/\r?\n/);
  const requests: RawRequest[] = [];
  for (const raw of lines) {
    const line = raw.replace(/^\s*[$>]\s+/, '').trim();
    const start = line.search(/(^|[\s|&;(])curl\s/);
    if (start < 0 || line.startsWith('#')) continue;
    const request = parseCurlCommand(line.slice(start).replace(/^[\s|&;(]+/, ''));
    if (request) requests.push(request);
  }
  return requests;
}

function parseCurlCommand(command: string): RawRequest | null {
  const tokens = tokenize(command).slice(1);
  let method: string | undefined;
  let url: Array<string | Ref> | undefined;
  const headers: Array<[string, Array<string | Ref>]> = [];
  const data: ShellToken[] = [];
  const form: ShellToken[] = [];
  let jsonFlag = false;
  let getMode = false;
  let head = false;
  let basicAuth = false;

  for (let i = 0; i < tokens.length; i++) {
    const { text } = tokens[i];
    const next = () => tokens[++i];
    let flag = text;
    let inline: ShellToken | undefined;
    if (/^--[\w-]+=/.test(text)) {
      flag = text.slice(0, text.indexOf('='));
      inline = { text: text.slice(text.indexOf('=') + 1), expands: tokens[i].expands };
    } else if (/^-[XHdFuAbe].+/.test(text) && !text.startsWith('--')) {
      flag = text.slice(0, 2);
      inline = { text: text.slice(2), expands: tokens[i].expands };
    }
    const value = () => inline ?? next();

    switch (flag) {
      case '-X': case '--request': method = value()?.text.toUpperCase(); break;
      case '-H': case '--header': {
        const header = value();
        if (!header) return null;
        const colon = header.text.indexOf(':');
        if (colon > 0) {
          headers.push([header.text.slice(0, colon).trim(), withShellRefs({ text: header.text.slice(colon + 1).trim(), expands: header.expands })]);
        }
        break;
      }
      case '-d': case '--data': case '--data-raw': case '--data-binary': case '--data-ascii': case '--data-urlencode': {
        const piece = value();
        if (!piece) return null;
        data.push(piece);
        break;
      }
      case '--json': { const piece = value(); if (!piece) return null; data.push(piece); jsonFlag = true; break; }
      case '-F': case '--form': case '--form-string': { const piece = value(); if (!piece) return null; form.push(piece); break; }
      case '-u': case '--user': value(); basicAuth = true; break;
      case '-A': case '--user-agent': { const agent = value(); if (agent) headers.push(['User-Agent', [agent.text]]); break; }
      case '-G': case '--get': getMode = true; break;
      case '-I': case '--head': head = true; break;
      case '--url': { const target = value(); if (target) url = withShellRefs(target); break; }
      default:
        if (CURL_FLAGS_WITH_VALUE.has(flag) && !inline) i++;
        else if (!text.startsWith('-') && !url) url = withShellRefs(tokens[i]);
    }
  }

  if (!url) return null;
  const resolvedMethod = method || (head ? 'HEAD' : getMode ? 'GET' : data.length || form.length ? 'POST' : 'GET');
  const request: RawRequest = { method: resolvedMethod, url, headers, basicAuth: basicAuth || undefined };

  if (form.length > 0) {
    const fields: Record<string, Value> = {};
    const fileFields: string[] = [];
    for (const piece of form) {
      const eq = piece.text.indexOf('=');
      if (eq < 1) return null;
      const key = piece.text.slice(0, eq);
      const raw = piece.text.slice(eq + 1);
      if (raw.startsWith('@')) {
        fileFields.push(key);
        fields[key] = raw.slice(1).replace(/;.*$/, '');
      } else if (raw.startsWith('<')) {
        return null;
      } else {
        fields[key] = withShellValue({ text: raw, expands: piece.expands });
      }
    }
    request.body = { kind: 'multipart', value: fields, fileFields: fileFields.length > 0 ? fileFields : undefined };
  } else if (data.length > 0) {
    if (data.some(piece => piece.text.startsWith('@'))) return null;
    const contentType = headers.find(([name]) => name.toLowerCase() === 'content-type');
    const declared = contentType ? plainText(contentType[1]).toLowerCase() : jsonFlag ? 'application/json' : '';
    const joined = data.map(piece => piece.text).join('&');
    const looksJson = /^\s*[\[{]/.test(joined);
    if (getMode) {
      request.query = parseFormPairs(data) ?? undefined;
      if (!request.query) return null;
    } else if (declared.includes('json') || (looksJson && !declared)) {
      if (data.length !== 1) return null;
      try {
        request.body = { kind: 'json', value: JSON.parse(data[0].text) as Value };
      } catch {
        return null;
      }
    } else {
      const pairs = parseFormPairs(data);
      if (!pairs) return null;
      request.body = { kind: 'form', value: pairs };
    }
  }

  return request;
}

function withShellValue(token: ShellToken): Value {
  const parts = withShellRefs(token);
  if (parts.length === 1) return parts[0];
  return new Template(parts);
}

function parseFormPairs(data: ShellToken[]): Record<string, Value> | null {
  const fields: Record<string, Value> = {};
  for (const piece of data) {
    for (const pair of piece.text.split('&')) {
      if (!pair) continue;
      const eq = pair.indexOf('=');
      if (eq < 1) return null;
      let key: string;
      let raw: string;
      try {
        key = decodeURIComponent(pair.slice(0, eq));
        raw = decodeURIComponent(pair.slice(eq + 1).replace(/\+/g, ' '));
      } catch {
        return null;
      }
      fields[key] = withShellValue({ text: raw, expands: piece.expands });
    }
  }
  return Object.keys(fields).length > 0 ? fields : null;
}

/* ------------------------------------------------------------- fetch, axios */

class ParseFailure extends Error {}

/** Reads the JavaScript values that appear in examples: literals, objects, arrays, templates, variables */
class ScriptReader {
  pos = 0;

  constructor(readonly src: string, start = 0) {
    this.pos = start;
  }

  fail(message: string): never {
    throw new ParseFailure(message);
  }

  skip(): void {
    for (;;) {
      while (this.pos < this.src.length && /\s/.test(this.src[this.pos])) this.pos++;
      if (this.src.startsWith('//', this.pos)) {
        while (this.pos < this.src.length && this.src[this.pos] !== '\n') this.pos++;
      } else if (this.src.startsWith('/*', this.pos)) {
        const end = this.src.indexOf('*/', this.pos + 2);
        this.pos = end < 0 ? this.src.length : end + 2;
      } else {
        return;
      }
    }
  }

  peek(): string {
    this.skip();
    return this.src[this.pos] ?? '';
  }

  eat(ch: string): boolean {
    if (this.peek() === ch) {
      this.pos++;
      return true;
    }
    return false;
  }

  expect(ch: string): void {
    if (!this.eat(ch)) this.fail(`expected ${ch}`);
  }

  value(): Value {
    let left = this.primary();
    while (this.peek() === '+') {
      this.pos++;
      const right = this.primary();
      left = concatenate(left, right, () => this.fail('cannot add these values'));
    }
    return left;
  }

  private primary(): Value {
    const ch = this.peek();
    if (ch === '{') return this.object();
    if (ch === '[') return this.array();
    if (ch === '"' || ch === "'") return this.string(ch);
    if (ch === '`') return this.template();
    if (/[-\d.]/.test(ch)) return this.number();
    if (/[A-Za-z_$]/.test(ch)) return this.identifier();
    return this.fail(`unexpected ${ch || 'end of input'}`);
  }

  private object(): Value {
    this.expect('{');
    const result: Record<string, Value> = {};
    while (!this.eat('}')) {
      const ch = this.peek();
      let key: string;
      if (ch === '"' || ch === "'") key = this.string(ch);
      else if (/[\w$]/.test(ch)) key = this.word();
      else return this.fail('unsupported object key');
      if (this.eat(':')) {
        result[key] = this.value();
      } else if (this.peek() === ',' || this.peek() === '}') {
        result[key] = new Ref(key);
      } else {
        return this.fail('unsupported object member');
      }
      if (!this.eat(',') && this.peek() !== '}') this.fail('expected , or }');
    }
    return result;
  }

  private array(): Value {
    this.expect('[');
    const items: Value[] = [];
    while (!this.eat(']')) {
      items.push(this.value());
      if (!this.eat(',') && this.peek() !== ']') this.fail('expected , or ]');
    }
    return items;
  }

  private escape(ch: string): string {
    const map: Record<string, string> = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v', '0': '\0' };
    return map[ch] ?? ch;
  }

  private string(quote: string): string {
    this.pos++;
    let out = '';
    while (this.pos < this.src.length && this.src[this.pos] !== quote) {
      if (this.src[this.pos] === '\\') {
        const next = this.src[this.pos + 1];
        if (next === 'u' || next === 'x') this.fail('unsupported escape');
        out += this.escape(next);
        this.pos += 2;
      } else {
        out += this.src[this.pos++];
      }
    }
    if (this.src[this.pos] !== quote) this.fail('unterminated string');
    this.pos++;
    return out;
  }

  private template(): Value {
    this.pos++;
    const parts: Array<string | Ref> = [];
    let text = '';
    while (this.pos < this.src.length && this.src[this.pos] !== '`') {
      if (this.src[this.pos] === '\\') {
        text += this.escape(this.src[this.pos + 1]);
        this.pos += 2;
      } else if (this.src.startsWith('${', this.pos)) {
        const end = this.src.indexOf('}', this.pos);
        if (end < 0) this.fail('unterminated template');
        const expression = this.src.slice(this.pos + 2, end).trim();
        if (!/^[A-Za-z_$][\w$]*(?:(?:\.|\?\.)[A-Za-z_$][\w$]*)*$/.test(expression)) this.fail('template holds an expression');
        if (text) parts.push(text);
        text = '';
        parts.push(new Ref(expression.split(/\.|\?\./).pop()!));
        this.pos = end + 1;
      } else {
        text += this.src[this.pos++];
      }
    }
    if (this.src[this.pos] !== '`') this.fail('unterminated template');
    this.pos++;
    if (text) parts.push(text);
    if (parts.length === 0) return '';
    if (parts.length === 1 && typeof parts[0] === 'string') return parts[0];
    return new Template(parts);
  }

  private number(): number {
    const match = /^-?(?:\d[\d_]*\.?\d*|\.\d+)(?:e[+-]?\d+)?/i.exec(this.src.slice(this.pos));
    if (!match) this.fail('bad number');
    this.pos += match[0].length;
    return Number(match[0].replace(/_/g, ''));
  }

  private word(): string {
    const match = /^[\w$]+/.exec(this.src.slice(this.pos));
    if (!match) this.fail('expected a name');
    this.pos += match[0].length;
    return match[0];
  }

  private identifier(): Value {
    const first = this.word();
    if (first === 'true') return true;
    if (first === 'false') return false;
    if (first === 'null') return null;
    if (first === 'undefined') return undefined;
    if (first === 'await') return this.value();
    if (first === 'new') {
      const constructorName = this.word();
      if (constructorName === 'URLSearchParams' && this.eat('(')) {
        const inner = this.peek() === ')' ? {} : this.value();
        this.expect(')');
        return new FormOf(inner);
      }
      return this.fail('unsupported constructor');
    }
    let name = first;
    let last = first;
    for (;;) {
      if (this.src.startsWith('.', this.pos) || this.src.startsWith('?.', this.pos)) {
        this.pos += this.src[this.pos] === '?' ? 2 : 1;
        last = this.word();
        name += '.' + last;
      } else {
        break;
      }
    }
    if (name === 'JSON.stringify' && this.eat('(')) {
      const inner = this.value();
      while (this.eat(',')) this.value();
      this.expect(')');
      return new JsonOf(inner);
    }
    if (this.peek() === '(') return this.fail('function calls are not supported');
    return new Ref(last);
  }
}

function concatenate(left: Value, right: Value, fail: () => never): Value {
  const asParts = (value: Value): Array<string | Ref> | null => {
    if (typeof value === 'string') return [value];
    if (typeof value === 'number') return [String(value)];
    if (value instanceof Ref) return [value];
    if (value instanceof Template) return value.parts;
    return null;
  };
  const a = asParts(left);
  const b = asParts(right);
  if (!a || !b) return fail();
  const parts = [...a, ...b];
  return parts.every(part => typeof part === 'string') ? parts.join('') : new Template(parts);
}

function partsOf(value: Value): Array<string | Ref> | null {
  if (typeof value === 'string') return [value];
  if (value instanceof Ref) return [value];
  if (value instanceof Template) return value.parts;
  return null;
}

/** The index just after the `(` that opens each call matching `pattern` */
function callSites(code: string, pattern: RegExp): Array<{ match: RegExpExecArray; open: number }> {
  const sites: Array<{ match: RegExpExecArray; open: number }> = [];
  const regex = new RegExp(pattern.source, 'g');
  let match: RegExpExecArray | null;
  while ((match = regex.exec(code)) !== null) {
    sites.push({ match, open: match.index + match[0].length });
  }
  return sites;
}

function parseScript(code: string): RawRequest[] {
  const requests: RawRequest[] = [];

  for (const { open } of callSites(code, /(?<![\w$.])fetch\s*\(/)) {
    try {
      const reader = new ScriptReader(code, open);
      const url = partsOf(reader.value());
      if (!url) continue;
      const options = reader.eat(',') && reader.peek() === '{' ? (reader.value() as Record<string, Value>) : {};
      if (options.method !== undefined && typeof options.method !== 'string') continue;
      const request = scriptRequest(options.method ?? 'GET', url, options, options.body);
      if (request) requests.push(request);
    } catch (error) {
      if (!(error instanceof ParseFailure)) throw error;
    }
  }

  const verbs = 'get|delete|head|options|post|put|patch';
  for (const { match, open } of callSites(code, new RegExp(`(?<![\\w$.])axios\\.(${verbs})\\s*\\(`))) {
    try {
      const verb = match[1];
      const reader = new ScriptReader(code, open);
      const url = partsOf(reader.value());
      if (!url) continue;
      let body: Value;
      if (['post', 'put', 'patch'].includes(verb) && reader.eat(',')) body = reader.value();
      const config = reader.eat(',') && reader.peek() === '{' ? (reader.value() as Record<string, Value>) : {};
      const request = scriptRequest(verb, url, config, body === undefined || body instanceof FormOf ? body : new JsonOf(body), true);
      if (request) requests.push(request);
    } catch (error) {
      if (!(error instanceof ParseFailure)) throw error;
    }
  }

  for (const { open } of callSites(code, /(?<![\w$.])axios(?:\.request)?\s*\(\s*(?=\{)/)) {
    try {
      const config = new ScriptReader(code, open).value() as Record<string, Value>;
      const url = partsOf(config.url);
      if (!url) continue;
      if (config.method !== undefined && typeof config.method !== 'string') continue;
      const data = config.data;
      const request = scriptRequest(config.method ?? 'get', url, config, data === undefined || data instanceof FormOf ? data : new JsonOf(data), true);
      if (request) requests.push(request);
    } catch (error) {
      if (!(error instanceof ParseFailure)) throw error;
    }
  }

  return requests;
}

/**
 * @param options The fetch options, or the axios config
 * @param body fetch `body`, or axios data wrapped as JSON
 */
function scriptRequest(
  method: string,
  url: Array<string | Ref>,
  options: Record<string, Value>,
  body: Value,
  axios = false
): RawRequest | null {
  const headers: Array<[string, Array<string | Ref>]> = [];
  const headerObject = options.headers;
  if (headerObject && typeof headerObject === 'object' && !(headerObject instanceof Ref) && !(headerObject instanceof Template)
    && !(headerObject instanceof JsonOf) && !(headerObject instanceof FormOf) && !Array.isArray(headerObject)) {
    for (const [name, value] of Object.entries(headerObject)) {
      const parts = partsOf(value);
      if (parts) headers.push([name, parts]);
    }
  } else if (headerObject !== undefined) {
    return null;
  }

  const request: RawRequest = { method: method.toUpperCase(), url, headers };

  if (axios && options.auth && typeof options.auth === 'object') request.basicAuth = true;
  if (axios && options.params && typeof options.params === 'object' && !(options.params instanceof Ref)) {
    request.query = options.params as Record<string, Value>;
  }

  if (body !== undefined && body !== null) {
    if (body instanceof FormOf) {
      if (!body.value || typeof body.value !== 'object' || body.value instanceof Ref || Array.isArray(body.value)) return null;
      request.body = { kind: 'form', value: body.value as Value };
    } else if (body instanceof JsonOf) {
      request.body = { kind: 'json', value: body.value as Value };
    } else if (typeof body === 'string') {
      try {
        request.body = { kind: 'json', value: JSON.parse(body) as Value };
      } catch {
        return null;
      }
    } else {
      return null;
    }
  }
  return request;
}

/* --------------------------------------------------------------- the tool */

function toEnvName(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase().replace(/[^A-Z0-9_]/g, '_');
}

function toArgName(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/[^A-Za-z0-9_]/g, '_').toLowerCase();
}

function typeOf(value: Value): string | undefined {
  if (typeof value === 'string') return 'string';
  if (typeof value === 'number') return Number.isInteger(value) ? 'integer' : 'number';
  if (typeof value === 'boolean') return 'boolean';
  if (Array.isArray(value)) return 'array';
  if (value && typeof value === 'object' && !(value instanceof Ref) && !(value instanceof Template)
    && !(value instanceof JsonOf) && !(value instanceof FormOf)) return 'object';
  return undefined;
}

/** A JSON-safe copy of an example value, with references dropped */
function literal(value: Value): unknown {
  if (value instanceof Ref || value instanceof Template || value instanceof JsonOf || value instanceof FormOf) return undefined;
  if (Array.isArray(value)) return value.map(literal);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, literal(inner)]));
  }
  return value;
}

function schemaFor(value: Value, label: string): Record<string, any> {
  const schema: Record<string, any> = {};
  const type = typeOf(value);
  if (type) schema.type = type;
  const example = literal(value);
  if (example !== undefined && example !== null) {
    const text = JSON.stringify(example);
    schema.description = `${label}. Example: ${text.length > 80 ? text.slice(0, 77) + '...' : text}`;
  } else {
    schema.description = `${label}. The README example takes this from a variable.`;
  }
  return schema;
}

function buildTool(request: RawRequest, heading: string): HttpExampleTool | null {
  // Join the URL, turning every reference into a path placeholder
  let joined = '';
  const refNames = new Map<string, string>();
  for (const part of request.url) {
    if (part instanceof Ref) {
      const arg = toArgName(part.name);
      refNames.set(part.name, arg);
      joined += `{${arg}}`;
    } else {
      joined += part;
    }
  }

  const split = /^(https?:\/\/[^\/?#\s]+)([^?#]*)(?:\?([^#]*))?/.exec(joined);
  if (!split || /[{}<>$]/.test(split[1])) return null;
  const baseUrl = split[1];
  const pathPattern = split[2] || '/';
  const queryText = split[3];

  const path = pathPattern
    .split('/')
    .map(segment => {
      const named = /^:([A-Za-z_]\w*)$/.exec(segment) || /^<([A-Za-z_][\w-]*)>$/.exec(segment) || /^\[([A-Za-z_][\w-]*)\]$/.exec(segment);
      return named ? `{${toArgName(named[1])}}` : segment;
    })
    .join('/');

  const properties: Record<string, any> = {};
  const required: string[] = [];
  const parameters: HttpCall['parameters'] = [];

  for (const placeholder of path.matchAll(/\{([^}]+)\}/g)) {
    const name = placeholder[1];
    if (properties[name]) continue;
    properties[name] = { type: 'string', description: `Value for {${name}} in the path` };
    required.push(name);
    parameters.push({ name, in: 'path' });
  }

  const addQuery = (name: string, value: Value) => {
    if (properties[name]) return false;
    properties[name] = schemaFor(value, `Query parameter ${name}`);
    parameters.push({ name, in: 'query' });
    return true;
  };

  if (queryText) {
    for (const pair of queryText.split('&')) {
      if (!pair) continue;
      const eq = pair.indexOf('=');
      let name: string;
      let value: string;
      try {
        name = decodeURIComponent(eq < 0 ? pair : pair.slice(0, eq));
        value = decodeURIComponent(eq < 0 ? '' : pair.slice(eq + 1).replace(/\+/g, ' '));
      } catch {
        return null;
      }
      const placeholder = /^\{(.+)\}$/.exec(value);
      if (!addQuery(name, placeholder ? new Ref(placeholder[1]) : value)) return null;
    }
  }
  for (const [name, value] of Object.entries(request.query ?? {})) {
    if (!addQuery(name, value)) return null;
  }

  const http: HttpCall = { method: request.method, path, baseUrl, parameters };
  const staticHeaders: Record<string, string> = {};

  for (const [name, parts] of request.headers) {
    const lower = name.toLowerCase();
    if (lower === 'content-type' || lower === 'content-length' || lower === 'host') continue;
    const hasRef = parts.some(part => part instanceof Ref);
    const text = parts.filter((part): part is string => typeof part === 'string').join('');

    if (lower === 'authorization' || SECRET_HEADER.test(name) || hasRef) {
      if (http.auth) continue;
      const ref = parts.find((part): part is Ref => part instanceof Ref);
      const prefix = typeof parts[0] === 'string' && hasRef ? parts[0] : '';
      if (lower === 'authorization') {
        if (/^bearer\s*$/i.test(prefix) || (!hasRef && /^bearer\s/i.test(text))) {
          http.auth = { kind: 'bearer', env: ref ? toEnvName(ref.name) : 'API_TOKEN' };
        } else if (!hasRef && /^basic\s/i.test(text)) {
          http.auth = { kind: 'basic', env: 'API_BASIC_AUTH' };
        } else {
          http.auth = { kind: 'header', name, env: ref ? toEnvName(ref.name) : 'API_TOKEN', ...(prefix ? { prefix } : {}) };
        }
      } else if (SECRET_HEADER.test(name) || hasRef) {
        http.auth = { kind: 'header', name, env: ref ? toEnvName(ref.name) : toEnvName(name), ...(prefix ? { prefix } : {}) };
      }
    } else if (text) {
      staticHeaders[name] = text;
    }
  }
  if (request.basicAuth && !http.auth) http.auth = { kind: 'basic', env: 'API_BASIC_AUTH' };
  if (Object.keys(staticHeaders).length > 0) http.headers = staticHeaders;

  const contentTypeHeader = request.headers.find(([name]) => name.toLowerCase() === 'content-type');
  const declaredType = contentTypeHeader
    ? contentTypeHeader[1].filter((part): part is string => typeof part === 'string').join('')
    : undefined;

  if (request.body) {
    const { kind, value } = request.body;
    const contentType = kind === 'multipart'
      ? 'multipart/form-data'
      : kind === 'form'
        ? 'application/x-www-form-urlencoded'
        : declaredType && /json/i.test(declaredType) ? declaredType.split(';')[0].trim() : 'application/json';

    if (value && typeof value === 'object' && !Array.isArray(value) && typeOf(value) === 'object') {
      const fields = Object.keys(value as Record<string, Value>);
      if (fields.length === 0) {
        http.body = { contentType, fields: [] };
      } else {
        for (const field of fields) {
          if (properties[field]) return null;
          const fieldValue = (value as Record<string, Value>)[field];
          const isFile = request.body.fileFields?.includes(field);
          properties[field] = isFile
            ? { type: 'string', description: 'File content as text, sent as an uploaded file.' }
            : schemaFor(fieldValue, `Body field ${field}`);
          required.push(field);
        }
        http.body = { contentType, fields };
        if (request.body.fileFields) http.body.fileFields = request.body.fileFields;
      }
    } else {
      if (properties.body) return null;
      properties.body = schemaFor(value, 'Request body');
      required.push('body');
      http.body = { contentType };
    }
  }

  const segments = path.split('/').filter(Boolean).map(segment => {
    const placeholder = /^\{(.+)\}$/.exec(segment);
    return placeholder ? `by_${placeholder[1]}` : segment;
  });
  const name = [request.method.toLowerCase(), ...segments]
    .join('_')
    .replace(/[^A-Za-z0-9_]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .toLowerCase();

  const summary = `${request.method} ${baseUrl}${path}`;
  return {
    name,
    description: heading ? `${heading.trim()}. Calls ${summary}.` : `Calls ${summary}.`,
    inputSchema: { type: 'object', properties, required },
    http,
  };
}
