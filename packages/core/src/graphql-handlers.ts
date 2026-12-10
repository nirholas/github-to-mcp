/**
 * @fileoverview The shared code behind every GraphQL handler in a generated server
 * @copyright Copyright (c) 2024-2026 nirholas
 * @license MIT
 */

/**
 * Shared code that every GraphQL handler in a generated TypeScript server calls.
 * Emitted once, only when the server has at least one such handler.
 */
export const GRAPHQL_RUNTIME_TS = `// GraphQL access for tools generated from schema files.
// The endpoint is the one the repository states. Set GRAPHQL_ENDPOINT to use another (or, when the
// repository states none, to name one), and GRAPHQL_TOKEN to send a bearer token.
interface GraphqlCall {
  operation: 'query' | 'mutation';
  query: string;
  variables: string[];
  endpoint?: string;
}

async function callGraphql(call: GraphqlCall, args: Record<string, unknown>) {
  const endpoint = process.env.GRAPHQL_ENDPOINT || call.endpoint || '';
  if (!/^https?:\\/\\//i.test(endpoint)) {
    throw new Error('The repository does not state a GraphQL endpoint. Set GRAPHQL_ENDPOINT to the URL that accepts GraphQL requests.');
  }

  const variables: Record<string, unknown> = {};
  for (const name of call.variables) {
    if (args[name] !== undefined) variables[name] = args[name];
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json', 'Accept': 'application/json' };
  if (process.env.GRAPHQL_TOKEN) headers['Authorization'] = 'Bearer ' + process.env.GRAPHQL_TOKEN;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({ query: call.query, variables })
  });

  const raw = await response.text();
  if (!response.ok) {
    const hint = (response.status === 401 || response.status === 403) && !process.env.GRAPHQL_TOKEN
      ? '\\nThis endpoint may need credentials. Set GRAPHQL_TOKEN and restart the server.'
      : '';
    throw new Error('HTTP ' + response.status + ' ' + response.statusText + '\\n' + raw + hint);
  }

  let result: { data?: unknown; errors?: unknown[] };
  try {
    result = JSON.parse(raw);
  } catch {
    throw new Error('The endpoint did not answer with JSON: ' + raw.slice(0, 200));
  }

  if (result.errors && result.errors.length > 0) {
    return {
      content: [{ type: 'text', text: 'GraphQL errors: ' + JSON.stringify(result.errors, null, 2) }],
      isError: true
    };
  }
  return { content: [{ type: 'text', text: JSON.stringify(result.data, null, 2) }] };
}`;

/**
 * Shared code that every GraphQL handler in a generated Python server calls.
 * Emitted once, only when the server has at least one such handler.
 */
export const GRAPHQL_RUNTIME_PY = `# GraphQL access for tools generated from schema files.
# The endpoint is the one the repository states. Set GRAPHQL_ENDPOINT to use another (or, when the
# repository states none, to name one), and GRAPHQL_TOKEN to send a bearer token.
async def call_graphql(call: dict[str, Any], arguments: dict[str, Any]) -> list[TextContent]:
    import httpx

    endpoint = os.environ.get("GRAPHQL_ENDPOINT") or call.get("endpoint") or ""
    if not re.match(r"^https?://", endpoint, re.IGNORECASE):
        raise ValueError("The repository does not state a GraphQL endpoint. Set GRAPHQL_ENDPOINT to the URL that accepts GraphQL requests.")

    variables = {name: arguments[name] for name in call["variables"] if arguments.get(name) is not None}

    headers = {"Content-Type": "application/json", "Accept": "application/json"}
    token = os.environ.get("GRAPHQL_TOKEN")
    if token:
        headers["Authorization"] = "Bearer " + token

    async with httpx.AsyncClient(timeout=30) as client:
        response = await client.post(endpoint, headers=headers, json={"query": call["query"], "variables": variables})

    if response.is_error:
        hint = ""
        if response.status_code in (401, 403) and not token:
            hint = "\\nThis endpoint may need credentials. Set GRAPHQL_TOKEN and restart the server."
        raise RuntimeError(f"HTTP {response.status_code} {response.reason_phrase}\\n{response.text}{hint}")

    try:
        result = response.json()
    except ValueError:
        raise RuntimeError("The endpoint did not answer with JSON: " + response.text[:200])

    if result.get("errors"):
        raise RuntimeError("GraphQL errors: " + json.dumps(result["errors"], indent=2))
    return [TextContent(type="text", text=json.dumps(result.get("data"), indent=2))]
`;
