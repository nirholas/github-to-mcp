/**
 * @fileoverview Python MCP server code generator
 * @copyright Copyright (c) 2024-2026 nirholas
 * @license MIT
 */

import type { ExtractedTool } from './types';
import { isCallable } from './callable';

/**
 * Render a JSON value as a Python literal (JSON's true, false and null are not Python).
 */
function toPython(value: unknown): string {
  if (value === null || value === undefined) return 'None';
  if (value === true) return 'True';
  if (value === false) return 'False';
  if (typeof value === 'number') return String(value);
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(toPython).join(', ')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${JSON.stringify(k)}: ${toPython(v)}`);
  return `{${entries.join(', ')}}`;
}

/**
 * Shared code that every OpenAPI handler in a generated Python server calls.
 * Emitted once, only when the server has at least one such handler.
 */
const OPENAPI_RUNTIME_PY = `# HTTP access for tools generated from OpenAPI documents.
# Set API_BASE_URL to point every call at another host (a staging server, a local copy).
def _text(value: Any) -> str:
    if value is True:
        return "true"
    if value is False:
        return "false"
    return str(value)

def _form_pairs(payload: Any) -> list[tuple[str, str]]:
    if not isinstance(payload, dict):
        raise ValueError("A form body must be an object of fields")
    pairs = []
    for key, value in payload.items():
        if value is None:
            continue
        for item in value if isinstance(value, list) else [value]:
            pairs.append((key, json.dumps(item) if isinstance(item, (dict, list)) else _text(item)))
    return pairs

async def call_api(call: dict[str, Any], arguments: dict[str, Any]) -> list[TextContent]:
    import httpx

    base = (os.environ.get("API_BASE_URL") or call.get("baseUrl") or "").rstrip("/")
    if not base.lower().startswith(("http://", "https://")):
        raise ValueError("This API document does not name an absolute server URL. Set API_BASE_URL, for example https://api.example.com/v1")

    headers = {"Accept": "application/json", **call.get("headers", {})}
    query: list[tuple[str, str]] = []
    path = call["path"]

    for param in call["parameters"]:
        value = arguments.get(param["name"])
        if value is None:
            continue
        if param["in"] == "path":
            path = path.replace("{" + param["name"] + "}", quote(_text(value), safe=""))
        elif param["in"] == "header":
            headers[param["name"]] = _text(value)
        else:
            for item in value if isinstance(value, list) else [value]:
                query.append((param["name"], json.dumps(item) if isinstance(item, (dict, list)) else _text(item)))

    unfilled = re.search(r"\{([^}]+)\}", path)
    if unfilled:
        raise ValueError("Missing required path parameter " + unfilled.group(1))

    content = None
    files = None
    spec = call.get("body")
    if spec:
        if spec.get("fields") is not None:
            payload = {field: arguments[field] for field in spec["fields"] if field in arguments}
            present = True
        else:
            payload = arguments.get("body")
            present = "body" in arguments
        if present:
            if spec["contentType"] == "multipart/form-data":
                # httpx adds the Content-Type header, with the boundary it chose
                uploads = spec.get("fileFields", [])
                files = [(key, (key if key in uploads else None, value)) for key, value in _form_pairs(payload)] or None
            elif spec["contentType"] == "application/x-www-form-urlencoded":
                headers["Content-Type"] = spec["contentType"]
                content = urlencode(_form_pairs(payload))
            else:
                headers["Content-Type"] = spec["contentType"]
                content = json.dumps(payload)

    auth = call.get("auth")
    secret = os.environ.get(auth["env"]) if auth else None
    if auth and secret:
        if auth["kind"] == "bearer":
            headers["Authorization"] = "Bearer " + secret
        elif auth["kind"] == "basic":
            headers["Authorization"] = "Basic " + base64.b64encode(secret.encode()).decode()
        elif auth["kind"] == "header":
            headers[auth["name"]] = auth.get("prefix", "") + secret
        elif auth["kind"] == "cookie":
            headers["Cookie"] = auth["name"] + "=" + secret
        else:
            query.append((auth["name"], secret))

    async with httpx.AsyncClient(timeout=30) as client:
        response = await client.request(call["method"], base + path, headers=headers, params=query or None, content=content, files=files)

    text = response.text
    if "json" in response.headers.get("content-type", "") and text:
        try:
            text = json.dumps(response.json(), indent=2)
        except ValueError:
            pass

    if response.is_error:
        hint = ""
        if auth and not secret and response.status_code in (401, 403):
            hint = "\\nThis operation needs credentials. Set " + auth["env"] + " and restart the server."
        raise RuntimeError(f"HTTP {response.status_code} {response.reason_phrase}\\n{text}{hint}")
    return [TextContent(type="text", text=text or f"HTTP {response.status_code} (no content)")]
`;

/**
 * Generate Python MCP server code from tools
 */
export class PythonGenerator {
  /**
   * Generate complete Python MCP server code
   */
  generateServer(allTools: ExtractedTool[], repoName: string, owner: string): string {
    // A tool with nothing to run is not registered at all, so no handler is ever a placeholder
    const tools = allTools.filter(isCallable);
    const toolDefinitions = this.generateToolDefinitions(tools);
    const toolHandlers = this.generateToolHandlers(tools, owner, repoName);
    
    return `"""
Auto-generated MCP server for ${repoName}
Generated by @nirholas/github-to-mcp
"""

import asyncio
${tools.some(t => t.http) ? 'import base64\n' : ''}import json
${tools.some(t => t.http) ? 'import os\nimport re\n' : ''}from typing import Any, Optional
${tools.some(t => t.http) ? 'from urllib.parse import quote, urlencode\n' : ''}from mcp.server import Server
from mcp.server.stdio import stdio_server
from mcp.types import Tool, TextContent

# Create server instance
server = Server("${repoName}-mcp")

# Tool definitions
TOOLS = [
${toolDefinitions}
]

${tools.some(t => t.http) ? OPENAPI_RUNTIME_PY + '\n' : ''}@server.list_tools()
async def list_tools() -> list[Tool]:
    """List all available tools."""
    return TOOLS

@server.call_tool()
async def call_tool(name: str, arguments: dict[str, Any]) -> list[TextContent]:
    """Handle tool calls."""
${toolHandlers}

async def main():
    """Run the MCP server."""
    async with stdio_server() as (read_stream, write_stream):
        await server.run(
            read_stream,
            write_stream,
            server.create_initialization_options()
        )

if __name__ == "__main__":
    asyncio.run(main())
`;
  }

  /**
   * Generate Python tool definitions
   */
  private generateToolDefinitions(tools: ExtractedTool[]): string {
    return tools.map(tool => {
      const propsStr = this.formatProperties(tool.inputSchema.properties || {});
      const requiredStr = JSON.stringify(tool.inputSchema.required || []);
      
      return `    Tool(
        name=${JSON.stringify(tool.name)},
        description="${this.escapeString(tool.description)}",
        inputSchema={
            "type": "object",
            "properties": ${propsStr},
            "required": ${requiredStr}
        }
    )`;
    }).join(',\n');
  }

  /**
   * Format properties dict for Python
   */
  private formatProperties(properties: Record<string, any>): string {
    if (Object.keys(properties).length === 0) return '{}';
    
    const entries = Object.entries(properties).map(([key, value]) => {
      return `${JSON.stringify(key)}: ${JSON.stringify(value)}`;
    });
    
    return `{\n            ${entries.join(',\n            ')}\n        }`;
  }

  /**
   * Generate tool handler switch/if statements
   */
  private generateToolHandlers(tools: ExtractedTool[], owner: string, repo: string): string {
    const handlers = tools.map((tool, index) => {
      const condition = index === 0 ? 'if' : 'elif';
      const impl = this.generatePythonImplementation(tool, owner, repo);
      
      return `    ${condition} name == ${JSON.stringify(tool.name)}:
${impl}`;
    });
    
    handlers.push(handlers.length === 0
      ? '    raise ValueError(f"Unknown tool: {name}")'
      : '    else:\n        raise ValueError(f"Unknown tool: {name}")');
    return handlers.join('\n');
  }

  /**
   * Generate Python implementation for a tool
   */
  private generatePythonImplementation(tool: ExtractedTool, owner: string, repo: string): string {
    // Check if it's a universal tool
    if (tool.source.type === 'universal') {
      return this.generateUniversalToolPython(tool.name, owner, repo);
    }

    // Tools that wrap an HTTP operation from an OpenAPI document
    if (tool.http) {
      return `        return await call_api(${toPython(tool.http)}, arguments)`;
    }

    return this.generateGraphQLToolPython(tool);
  }

  /**
   * Generate Python code for universal tools
   */
  private generateUniversalToolPython(name: string, owner: string, repo: string): string {
    switch (name) {
      case 'get_readme':
        return `        import httpx
        async with httpx.AsyncClient() as client:
            response = await client.get(
                "https://api.github.com/repos/${owner}/${repo}/readme",
                headers={"Accept": "application/vnd.github.raw"}
            )
            if response.status_code == 404:
                return [TextContent(type="text", text="No README found in this repository.")]
            response.raise_for_status()
            return [TextContent(type="text", text=response.text)]`;

      case 'list_files':
        return `        import httpx
        path = arguments.get("path", "")
        async with httpx.AsyncClient() as client:
            response = await client.get(
                f"https://api.github.com/repos/${owner}/${repo}/contents/{path}"
            )
            if response.status_code == 404:
                return [TextContent(type="text", text=f"Directory not found: {path or '/'}")]
            response.raise_for_status()
            data = response.json()
            files = [{"name": f["name"], "type": f["type"], "path": f["path"]} for f in data] if isinstance(data, list) else [data]
            return [TextContent(type="text", text=json.dumps(files, indent=2))]`;

      case 'read_file':
        return `        import httpx
        path = arguments.get("path", "")
        async with httpx.AsyncClient() as client:
            response = await client.get(
                f"https://api.github.com/repos/${owner}/${repo}/contents/{path}",
                headers={"Accept": "application/vnd.github.raw"}
            )
            if response.status_code == 404:
                return [TextContent(type="text", text=f"File not found: {path}. Use list_files to see available files.")]
            response.raise_for_status()
            return [TextContent(type="text", text=response.text)]`;

      case 'search_code':
        return `        import httpx
        query = arguments.get("query", "")
        async with httpx.AsyncClient() as client:
            response = await client.get(
                f"https://api.github.com/search/code?q={query}+repo:${owner}/${repo}"
            )
            if response.status_code == 403:
                return [TextContent(type="text", text="GitHub API rate limit exceeded. Try again later.")]
            if response.status_code == 422:
                return [TextContent(type="text", text="Search query invalid. Try a simpler search term.")]
            response.raise_for_status()
            data = response.json()
            if not data.get("items"):
                return [TextContent(type="text", text=f"No results found for: {query}")]
            results = [{"file": item["path"], "url": item["html_url"]} for item in data["items"][:10]]
            return [TextContent(type="text", text=json.dumps(results, indent=2))]`;

      default:
        throw new Error(`No Python implementation for the universal tool ${name}`);
    }
  }

  /**
   * Generate Python code for GraphQL tools
   */
  private generateGraphQLToolPython(tool: ExtractedTool): string {
    // isCallable has already checked that both are present
    const query = tool.implementation!.match(/query = `([^`]+)`/)![1];
    const endpoint = tool.implementation!.match(/fetch\('([^']+)'/)![1];
    return `        import httpx
        query = ${JSON.stringify(query)}
        async with httpx.AsyncClient() as client:
            response = await client.post(
                ${JSON.stringify(endpoint)},
                json={"query": query, "variables": arguments}
            )
            response.raise_for_status()
            result = response.json()
            if result.get("errors"):
                return [TextContent(type="text", text="GraphQL errors: " + json.dumps(result["errors"], indent=2))]
            return [TextContent(type="text", text=json.dumps(result.get("data", {}), indent=2))]`;
  }

  /**
   * Generate requirements.txt content
   */
  generateRequirements(): string {
    return `mcp>=1.0.0
httpx>=0.27.0
`;
  }

  /**
   * Generate pyproject.toml content
   */
  generatePyproject(repoName: string): string {
    return `[build-system]
requires = ["hatchling"]
build-backend = "hatchling.build"

[project]
name = "${repoName}-mcp"
version = "1.0.0"
description = "Auto-generated MCP server for ${repoName}"
readme = "README.md"
requires-python = ">=3.10"
dependencies = [
    "mcp>=1.0.0",
    "httpx>=0.27.0",
]

[project.scripts]
${repoName}-mcp = "${repoName.replace(/-/g, '_')}_mcp:main"
`;
  }

  /**
   * Escape string for Python
   */
  private escapeString(str: string): string {
    return str
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '\\"')
      .replace(/\n/g, '\\n');
  }
}
