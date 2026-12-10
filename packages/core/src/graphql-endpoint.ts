/**
 * @fileoverview Finds the GraphQL endpoint a repository states for its own schema
 * @copyright Copyright (c) 2024-2026 nirholas
 * @license MIT
 */

export interface TextFile {
  path: string;
  content: string;
}

export interface FoundEndpoint {
  url: string;
  /** The file that states it */
  file: string;
}

/** Root-level tool configuration that names a schema or an endpoint */
export const GRAPHQL_CONFIG_FILE = /^(\.graphqlrc(\.(ya?ml|json|[cm]?[jt]s))?|\.graphqlconfig|graphql\.config\.([cm]?[jt]s|ya?ml|json)|codegen\.([cm]?[jt]s|ya?ml|json)|apollo\.config\.[cm]?[jt]s|gqlconfig\.json|\.gqlconfig)$/;

/** Hosts that appear next to the word GraphQL in documentation but are not a service to send queries to */
const DOCUMENTATION_HOSTS = new Set([
  'graphql.org',
  'www.graphql.org',
  'spec.graphql.org',
  'graphql.github.io',
  'github.com',
  'www.github.com',
  'raw.githubusercontent.com',
  'gist.github.com',
  'npmjs.com',
  'www.npmjs.com',
  'apollographql.com',
  'www.apollographql.com',
  'shields.io',
  'img.shields.io',
  'medium.com',
  'youtube.com',
  'www.youtube.com',
  'twitter.com',
  'x.com',
]);

/** Reserved or placeholder names that documentation uses in place of a real host */
const PLACEHOLDER_HOST = /(^|\.)(example(\.(com|org|net))?|invalid|localdomain)$|^(your|my)[-_]?(domain|api|server|host|site|app)\b|^(domain|yourdomain|mydomain|host|hostname|server)(\.\w+)?$|[<>{}$]/i;

const LOCAL_HOST = /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(:\d+)?$/i;

const STATIC_FILE = /\.(md|png|jpe?g|gif|svg|html?|pdf|txt|json|ya?ml|zip|tgz|css|js)$/i;

function parseCandidate(raw: string): URL | null {
  const trimmed = raw.replace(/[)\].,;:'"`>*]+$/, '');
  if (/[<>{}$]/.test(trimmed)) return null;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url;
  } catch {
    return null;
  }
}

function isUsable(url: URL): boolean {
  const host = url.host.toLowerCase();
  if (DOCUMENTATION_HOSTS.has(host)) return false;
  if (!LOCAL_HOST.test(host) && PLACEHOLDER_HOST.test(url.hostname)) return false;
  return !STATIC_FILE.test(url.pathname);
}

function namesGraphql(url: URL): boolean {
  return /(^|[./_-])(graphql|gql)([./_?-]|$)/i.test(url.host + url.pathname);
}

interface Candidate {
  url: string;
  file: string;
  rank: number;
}

const URL_PATTERN = /https?:\/\/[^\s'"`<>]+/g;

/** A configuration file states its endpoint under a key such as `schema`, `endpoint`, `url` or `uri` */
function fromConfig(file: TextFile): Candidate[] {
  const found: Candidate[] = [];
  const lines = file.content.split('\n');
  let inSchemaList = false;
  for (const line of lines) {
    const keyed = /\b(schema|endpoint|url|uri)\b/i.test(line);
    const listItem = /^\s*-\s+['"]?https?:\/\//.test(line);
    if (keyed) inSchemaList = /\bschema\s*:\s*$/i.test(line.trim());
    if (!keyed && !(inSchemaList && listItem)) {
      if (!listItem) inSchemaList = false;
      continue;
    }
    for (const match of line.matchAll(URL_PATTERN)) {
      const url = parseCandidate(match[0]);
      if (url && isUsable(url)) found.push({ url: url.toString(), file: file.path, rank: 0 });
    }
  }
  return found;
}

/** Comments in a schema, or a README, state the endpoint next to the word GraphQL or `endpoint` */
function fromProse(file: TextFile, baseRank: number): Candidate[] {
  const found: Candidate[] = [];
  for (const line of file.content.split('\n')) {
    const statesEndpoint = /\b(graphql|gql)\b/i.test(line) && /\b(endpoint|server|url|post|available at|served at|hosted at)\b/i.test(line);
    for (const match of line.matchAll(URL_PATTERN)) {
      const url = parseCandidate(match[0]);
      if (!url || !isUsable(url)) continue;
      if (namesGraphql(url)) found.push({ url: url.toString(), file: file.path, rank: baseRank });
      else if (statesEndpoint) found.push({ url: url.toString(), file: file.path, rank: baseRank + 1 });
    }
  }
  return found;
}

/**
 * The endpoint the repository says queries go to, or undefined when it says none.
 *
 * Looked at in this order, the first file to state one wins: tool configuration
 * (`.graphqlrc`, `codegen.yml`, ...), the schema files' own comments, then the README.
 * An address on the developer's own machine is used only when nothing else is stated.
 * Placeholder hosts and documentation links are never taken for an endpoint.
 */
export function findGraphqlEndpoint(files: { config: TextFile[]; schemas: TextFile[]; readme?: TextFile | null }): FoundEndpoint | undefined {
  const candidates: Candidate[] = [
    ...files.config.flatMap(fromConfig),
    ...files.schemas.flatMap(file => fromProse(file, 10)),
    ...(files.readme ? fromProse(files.readme, 20) : []),
  ];

  const ranked = candidates
    .map(candidate => ({
      ...candidate,
      rank: candidate.rank + (LOCAL_HOST.test(new URL(candidate.url).host) ? 100 : 0),
    }))
    .sort((a, b) => a.rank - b.rank);

  const best = ranked[0];
  return best ? { url: best.url, file: best.file } : undefined;
}
