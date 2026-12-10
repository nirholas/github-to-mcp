/**
 * @fileoverview The shared Go code behind the handlers of a generated Go server
 * @copyright Copyright (c) 2024-2026 nirholas
 * @license MIT
 */

import type { HttpCall } from './types';

/** A Go string literal for a JavaScript string (JSON escapes are valid Go escapes) */
export function goString(value: string): string {
  return JSON.stringify(value);
}

/** The Go composite literal for the `httpCall` a handler passes to `callApi` */
export function goHttpCall(call: HttpCall): string {
  const strings = (values: string[]) => `[]string{${values.map(goString).join(', ')}}`;
  const fields = [
    `Method: ${goString(call.method)}`,
    `Path: ${goString(call.path)}`,
    ...(call.baseUrl ? [`BaseURL: ${goString(call.baseUrl)}`] : []),
    `Parameters: []httpParam{${call.parameters.map(p => `{Name: ${goString(p.name)}, In: ${goString(p.in)}}`).join(', ')}}`,
    ...(call.headers && Object.keys(call.headers).length > 0
      ? [`Headers: map[string]string{${Object.entries(call.headers).map(([k, v]) => `${goString(k)}: ${goString(v)}`).join(', ')}}`]
      : []),
    ...(call.body
      ? [
          `Body: &httpBody{ContentType: ${goString(call.body.contentType)}, HasFields: ${call.body.fields ? 'true' : 'false'}, Fields: ${strings(call.body.fields ?? [])}, FileFields: ${strings(call.body.fileFields ?? [])}}`,
        ]
      : []),
    ...(call.auth
      ? [
          `Auth: &httpAuth{Kind: ${goString(call.auth.kind)}, Name: ${goString(call.auth.name ?? '')}, Env: ${goString(call.auth.env)}, Prefix: ${goString(call.auth.prefix ?? '')}}`,
        ]
      : []),
  ];
  return `httpCall{\n\t\t${fields.join(',\n\t\t')},\n\t}`;
}

/** Imports each runtime needs, so a server lists only the packages it uses (an unused import does not compile) */
export const GO_IMPORTS = {
  base: ['context', 'encoding/json', 'fmt', 'os'],
  github: ['io', 'net/http', 'net/url', 'strings'],
  http: ['bytes', 'encoding/base64', 'io', 'mime/multipart', 'net/http', 'net/url', 'sort', 'strconv', 'strings'],
  graphql: ['bytes', 'io', 'net/http', 'strings'],
} as const;

/**
 * GitHub access for the universal tools. Emitted only when the server has one.
 * GITHUB_TOKEN raises the rate limit from 60 to 5000 requests per hour (code search always needs it).
 */
export const GO_GITHUB_RUNTIME = `// GitHub API access. Set GITHUB_TOKEN to raise the rate limit from 60 to 5000
// requests per hour (code search always needs a token).
func githubGet(ctx context.Context, rawURL string, accept string) (int, []byte, error) {
	req, err := http.NewRequestWithContext(ctx, "GET", rawURL, nil)
	if err != nil {
		return 0, nil, err
	}
	req.Header.Set("Accept", accept)
	req.Header.Set("User-Agent", "github-to-mcp-generated-server")
	if token := os.Getenv("GITHUB_TOKEN"); token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return 0, nil, err
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(resp.Body)
	return resp.StatusCode, body, err
}

// githubPath escapes each segment of a repository path and keeps the slashes
func githubPath(path string) string {
	return (&url.URL{Path: strings.TrimPrefix(path, "/")}).EscapedPath()
}

func stringField(item map[string]interface{}, key string) string {
	value, _ := item[key].(string)
	return value
}
`;

/**
 * Shared code that every OpenAPI and README request handler in a generated Go server calls.
 * Emitted once, only when the server has at least one such handler. It does what the TypeScript
 * and Python request code does: the same URL rules, encodings, credentials and error text.
 */
export const GO_HTTP_RUNTIME = `// HTTP access for tools generated from OpenAPI documents and from requests shown in a README.
// Set API_BASE_URL to point every call at another host (a staging server, a local copy).
type httpParam struct {
	Name string
	In   string
}

type httpBody struct {
	ContentType string
	HasFields   bool
	Fields      []string
	FileFields  []string
}

type httpAuth struct {
	Kind   string
	Name   string
	Env    string
	Prefix string
}

type httpCall struct {
	Method     string
	Path       string
	BaseURL    string
	Parameters []httpParam
	Headers    map[string]string
	Body       *httpBody
	Auth       *httpAuth
}

type formEntry struct {
	Key   string
	Value string
}

func marshalJSON(value interface{}) string {
	var buffer bytes.Buffer
	encoder := json.NewEncoder(&buffer)
	encoder.SetEscapeHTML(false)
	if err := encoder.Encode(value); err != nil {
		return fmt.Sprintf("%v", value)
	}
	return strings.TrimRight(buffer.String(), "\\n")
}

func scalarString(value interface{}) string {
	switch v := value.(type) {
	case string:
		return v
	case bool:
		return strconv.FormatBool(v)
	case float64:
		return strconv.FormatFloat(v, 'f', -1, 64)
	default:
		return marshalJSON(v)
	}
}

func listItems(value interface{}) []interface{} {
	if items, ok := value.([]interface{}); ok {
		return items
	}
	return []interface{}{value}
}

// joinValue renders a value for a path segment or a header, where an array is a comma-separated list
func joinValue(value interface{}) string {
	items, ok := value.([]interface{})
	if !ok {
		return scalarString(value)
	}
	parts := make([]string, 0, len(items))
	for _, item := range items {
		parts = append(parts, scalarString(item))
	}
	return strings.Join(parts, ",")
}

func pathEscape(value string) string {
	return strings.ReplaceAll(url.QueryEscape(value), "+", "%20")
}

func containsString(list []string, value string) bool {
	for _, item := range list {
		if item == value {
			return true
		}
	}
	return false
}

// A form body is a flat list of fields. Arrays repeat the field, objects are sent as JSON.
func formEntries(payload interface{}) ([]formEntry, error) {
	fields, ok := payload.(map[string]interface{})
	if !ok {
		return nil, fmt.Errorf("A form body must be an object of fields")
	}
	keys := make([]string, 0, len(fields))
	for key := range fields {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	entries := []formEntry{}
	for _, key := range keys {
		if fields[key] == nil {
			continue
		}
		for _, item := range listItems(fields[key]) {
			entries = append(entries, formEntry{Key: key, Value: scalarString(item)})
		}
	}
	return entries, nil
}

func callApi(ctx context.Context, call httpCall, arguments map[string]interface{}) *mcp.CallToolResult {
	base := os.Getenv("API_BASE_URL")
	if base == "" {
		base = call.BaseURL
	}
	base = strings.TrimRight(base, "/")
	lowerBase := strings.ToLower(base)
	if !strings.HasPrefix(lowerBase, "http://") && !strings.HasPrefix(lowerBase, "https://") {
		return mcp.NewToolResultError("This API document does not name an absolute server URL. Set API_BASE_URL to the base URL of the API, including any path prefix.")
	}

	headers := map[string]string{"Accept": "application/json"}
	for name, value := range call.Headers {
		headers[name] = value
	}
	query := url.Values{}
	path := call.Path

	for _, param := range call.Parameters {
		value, present := arguments[param.Name]
		if !present || value == nil {
			continue
		}
		switch param.In {
		case "path":
			path = strings.ReplaceAll(path, "{"+param.Name+"}", pathEscape(joinValue(value)))
		case "header":
			headers[param.Name] = joinValue(value)
		default:
			for _, item := range listItems(value) {
				query.Add(param.Name, scalarString(item))
			}
		}
	}

	if start := strings.Index(path, "{"); start >= 0 {
		if end := strings.Index(path[start:], "}"); end > 1 {
			return mcp.NewToolResultError("Missing required path parameter " + path[start+1:start+end])
		}
	}

	var requestBody io.Reader
	if call.Body != nil {
		var payload interface{}
		present := false
		if call.Body.HasFields {
			fields := map[string]interface{}{}
			for _, field := range call.Body.Fields {
				if value, ok := arguments[field]; ok {
					fields[field] = value
				}
			}
			payload, present = fields, true
		} else {
			payload, present = arguments["body"]
		}
		if present {
			switch call.Body.ContentType {
			case "multipart/form-data":
				entries, err := formEntries(payload)
				if err != nil {
					return mcp.NewToolResultError(err.Error())
				}
				var buffer bytes.Buffer
				writer := multipart.NewWriter(&buffer)
				for _, entry := range entries {
					if containsString(call.Body.FileFields, entry.Key) {
						part, err := writer.CreateFormFile(entry.Key, entry.Key)
						if err == nil {
							_, err = io.WriteString(part, entry.Value)
						}
						if err != nil {
							return mcp.NewToolResultError(fmt.Sprintf("Failed to build the upload: %v", err))
						}
					} else if err := writer.WriteField(entry.Key, entry.Value); err != nil {
						return mcp.NewToolResultError(fmt.Sprintf("Failed to build the upload: %v", err))
					}
				}
				if err := writer.Close(); err != nil {
					return mcp.NewToolResultError(fmt.Sprintf("Failed to build the upload: %v", err))
				}
				headers["Content-Type"] = writer.FormDataContentType()
				requestBody = &buffer
			case "application/x-www-form-urlencoded":
				entries, err := formEntries(payload)
				if err != nil {
					return mcp.NewToolResultError(err.Error())
				}
				form := url.Values{}
				for _, entry := range entries {
					form.Add(entry.Key, entry.Value)
				}
				headers["Content-Type"] = call.Body.ContentType
				requestBody = strings.NewReader(form.Encode())
			default:
				headers["Content-Type"] = call.Body.ContentType
				requestBody = strings.NewReader(marshalJSON(payload))
			}
		}
	}

	secret := ""
	if call.Auth != nil {
		secret = os.Getenv(call.Auth.Env)
		if secret != "" {
			switch call.Auth.Kind {
			case "bearer":
				headers["Authorization"] = "Bearer " + secret
			case "basic":
				headers["Authorization"] = "Basic " + base64.StdEncoding.EncodeToString([]byte(secret))
			case "header":
				headers[call.Auth.Name] = call.Auth.Prefix + secret
			case "cookie":
				headers["Cookie"] = call.Auth.Name + "=" + secret
			default:
				query.Set(call.Auth.Name, secret)
			}
		}
	}

	target := base + path
	if encoded := query.Encode(); encoded != "" {
		target += "?" + encoded
	}
	req, err := http.NewRequestWithContext(ctx, call.Method, target, requestBody)
	if err != nil {
		return mcp.NewToolResultError(fmt.Sprintf("Failed to build request: %v", err))
	}
	for name, value := range headers {
		req.Header.Set(name, value)
	}

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return mcp.NewToolResultError(fmt.Sprintf("Request failed: %v", err))
	}
	defer resp.Body.Close()
	raw, err := io.ReadAll(resp.Body)
	if err != nil {
		return mcp.NewToolResultError(fmt.Sprintf("Failed to read response: %v", err))
	}

	text := string(raw)
	if strings.Contains(resp.Header.Get("Content-Type"), "json") && len(raw) > 0 {
		var pretty bytes.Buffer
		if json.Indent(&pretty, raw, "", "  ") == nil {
			text = pretty.String()
		}
	}

	if resp.StatusCode < 200 || resp.StatusCode > 299 {
		hint := ""
		if call.Auth != nil && secret == "" && (resp.StatusCode == 401 || resp.StatusCode == 403) {
			hint = "\\nThis operation needs credentials. Set " + call.Auth.Env + " and restart the server."
		}
		return mcp.NewToolResultError(fmt.Sprintf("HTTP %d %s\\n%s%s", resp.StatusCode, http.StatusText(resp.StatusCode), text, hint))
	}
	if text == "" {
		text = fmt.Sprintf("HTTP %d (no content)", resp.StatusCode)
	}
	return mcp.NewToolResultText(text)
}
`;

/**
 * Shared code that every GraphQL handler in a generated Go server calls.
 * Emitted once, only when the server has at least one such handler.
 */
export const GO_GRAPHQL_RUNTIME = `// GraphQL access for tools generated from schema files.
// The endpoint is the one the repository states. Set GRAPHQL_ENDPOINT to use another (or, when the
// repository states none, to name one), and GRAPHQL_TOKEN to send a bearer token.
type graphqlCall struct {
	Query     string
	Variables []string
	Endpoint  string
}

func callGraphql(ctx context.Context, call graphqlCall, arguments map[string]interface{}) *mcp.CallToolResult {
	endpoint := os.Getenv("GRAPHQL_ENDPOINT")
	if endpoint == "" {
		endpoint = call.Endpoint
	}
	lower := strings.ToLower(endpoint)
	if !strings.HasPrefix(lower, "http://") && !strings.HasPrefix(lower, "https://") {
		return mcp.NewToolResultError("The repository does not state a GraphQL endpoint. Set GRAPHQL_ENDPOINT to the URL that accepts GraphQL requests.")
	}

	variables := map[string]interface{}{}
	for _, name := range call.Variables {
		if value, ok := arguments[name]; ok && value != nil {
			variables[name] = value
		}
	}
	payload, err := json.Marshal(map[string]interface{}{"query": call.Query, "variables": variables})
	if err != nil {
		return mcp.NewToolResultError(fmt.Sprintf("Failed to encode request: %v", err))
	}

	req, err := http.NewRequestWithContext(ctx, "POST", endpoint, bytes.NewReader(payload))
	if err != nil {
		return mcp.NewToolResultError(fmt.Sprintf("Failed to build request: %v", err))
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")
	token := os.Getenv("GRAPHQL_TOKEN")
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return mcp.NewToolResultError(fmt.Sprintf("GraphQL request failed: %v", err))
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return mcp.NewToolResultError(fmt.Sprintf("Failed to read response: %v", err))
	}
	if resp.StatusCode < 200 || resp.StatusCode > 299 {
		hint := ""
		if (resp.StatusCode == 401 || resp.StatusCode == 403) && token == "" {
			hint = "\\nThis endpoint may need credentials. Set GRAPHQL_TOKEN and restart the server."
		}
		return mcp.NewToolResultError(fmt.Sprintf("HTTP %d %s\\n%s%s", resp.StatusCode, http.StatusText(resp.StatusCode), string(body), hint))
	}

	var result struct {
		Data   json.RawMessage   \`json:"data"\`
		Errors []json.RawMessage \`json:"errors"\`
	}
	if err := json.Unmarshal(body, &result); err != nil {
		return mcp.NewToolResultError(fmt.Sprintf("The endpoint did not answer with JSON: %v", err))
	}
	if len(result.Errors) > 0 {
		return mcp.NewToolResultError(fmt.Sprintf("GraphQL errors: %s", formatJSON(result.Errors)))
	}
	return mcp.NewToolResultText(formatJSON(result.Data))
}
`;
