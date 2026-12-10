/**
 * @fileoverview Dockerfile, Docker Compose and .dockerignore generator for the servers
 * that `result.save(dir)` writes.
 *
 * Every generated server speaks MCP over stdio and listens on no port, so the files here
 * expose no port, add no health check (there is nothing to probe) and expect the container
 * to be started with an open stdin (`docker run -i`). The COPY lines name the files the
 * saved server really has:
 *
 *   typescript  index.ts + package.json   run with `node index.ts` (Node 22.18 or newer)
 *   python      server.py + requirements.txt
 *   go          main.go + go.mod          built with `go mod tidy && go build`
 *
 * @copyright Copyright (c) 2024-2026 nirholas
 * @license MIT
 */

import type { GenerationResult, OutputLanguage } from './types';
import { GO_VERSION } from './go-generator';

export interface DockerOptions {
  /** Base image of the run stage (Go: the builder image). Defaults depend on the language. */
  baseImage?: string;
  /** Environment variables baked into the image, for example API_BASE_URL. */
  env?: Record<string, string>;
  /** Extra image labels. */
  labels?: Record<string, string>;
}

export interface DockerComposeOptions {
  /** Compose service name. Defaults to the repository name. */
  serviceName?: string;
  /** Environment variables set on the service. */
  env?: Record<string, string>;
}

/**
 * What the Docker files need to know: the part of a generation result that names the server.
 * `repo` ("owner/name") and the description are optional so the files can also be written
 * for a server whose source repository is not known.
 */
export type DockerSubject = Pick<GenerationResult, 'name'> & {
  repo?: string;
  metadata?: { description?: string | null };
};

const DEFAULT_IMAGES: Record<OutputLanguage, string> = {
  typescript: 'node:22-alpine',
  python: 'python:3.12-slim',
  // The builder image follows the `go` line of the go.mod the generator writes.
  go: `golang:${GO_VERSION.split('.').slice(0, 2).join('.')}-alpine`,
};

const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

function oneLine(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function dockerEnvLines(env: Record<string, string> = {}): string {
  return Object.entries(env)
    .map(([key, value]) => {
      if (!ENV_NAME.test(key)) {
        throw new Error(`Invalid environment variable name for Docker: ${JSON.stringify(key)}`);
      }
      return `ENV ${key}=${JSON.stringify(oneLine(String(value)))}`;
    })
    .join('\n');
}

function dockerLabelLines(subject: DockerSubject, labels: Record<string, string> = {}): string {
  const description = subject.metadata?.description || (subject.repo ? `MCP server for ${subject.repo}` : '');
  return Object.entries({
    'org.opencontainers.image.title': `${subject.name}-mcp-server`,
    ...(description ? { 'org.opencontainers.image.description': description } : {}),
    ...(subject.repo ? { 'org.opencontainers.image.source': `https://github.com/${subject.repo}` } : {}),
    ...labels,
  })
    .map(([key, value]) => {
      if (!/^[A-Za-z0-9._-]+$/.test(key)) {
        throw new Error(`Invalid image label name for Docker: ${JSON.stringify(key)}`);
      }
      return `LABEL ${key}=${JSON.stringify(oneLine(String(value)))}`;
    })
    .join('\n');
}

/** The image tag the generated header, Compose file and docs use for a server name. */
export function dockerImageName(name: string): string {
  return `${sanitizeName(name)}-mcp`;
}

function header(subject: DockerSubject, language: OutputLanguage): string {
  const image = dockerImageName(subject.name);
  return `# Dockerfile for the ${language} MCP server${subject.repo ? ` generated from ${subject.repo}` : ''}
# The server speaks MCP over stdio and listens on no port.
#   docker build -t ${image} .
#   docker run -i --rm ${image}
`;
}

function sanitizeName(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '-')
      .replace(/--+/g, '-')
      .replace(/^-|-$/g, '') || 'server'
  );
}

/**
 * Docker file generator for the servers written by `result.save(dir)`.
 */
export class DockerGenerator {
  /**
   * Generate the Dockerfile that builds and runs the saved server of the given language.
   */
  generateDockerfile(
    subject: DockerSubject,
    language: OutputLanguage = 'typescript',
    options: DockerOptions = {}
  ): string {
    switch (language) {
      case 'python':
        return this.pythonDockerfile(subject, options);
      case 'go':
        return this.goDockerfile(subject, options);
      case 'typescript':
        return this.typescriptDockerfile(subject, options);
      default:
        throw new Error(`No Dockerfile template for output language: ${String(language)}`);
    }
  }

  private typescriptDockerfile(subject: DockerSubject, options: DockerOptions): string {
    const env = dockerEnvLines(options.env);
    return `${header(subject, 'typescript')}
FROM ${options.baseImage || DEFAULT_IMAGES.typescript}

WORKDIR /app

# The server's only dependency is the MCP SDK. Node 22.18 or newer runs index.ts directly.
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund

COPY index.ts ./

${dockerLabelLines(subject, options.labels)}
ENV NODE_ENV=production
${env ? env + '\n' : ''}
USER node

CMD ["node", "index.ts"]
`;
  }

  private pythonDockerfile(subject: DockerSubject, options: DockerOptions): string {
    const env = dockerEnvLines(options.env);
    return `${header(subject, 'python')}
FROM ${options.baseImage || DEFAULT_IMAGES.python}

WORKDIR /app

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY server.py ./

RUN useradd --create-home --uid 1001 mcpserver

${dockerLabelLines(subject, options.labels)}
ENV PYTHONUNBUFFERED=1 \\
    PYTHONDONTWRITEBYTECODE=1
${env ? env + '\n' : ''}
USER mcpserver

CMD ["python", "server.py"]
`;
  }

  private goDockerfile(subject: DockerSubject, options: DockerOptions): string {
    const env = dockerEnvLines(options.env);
    const binary = `${sanitizeName(subject.name)}-mcp`;
    return `${header(subject, 'go')}
FROM ${options.baseImage || DEFAULT_IMAGES.go} AS build

WORKDIR /src

# go.mod has no go.sum yet: go mod tidy resolves and records the dependencies.
COPY go.mod main.go ./
RUN go mod tidy \\
    && CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/${binary} .

FROM alpine:3.20

# HTTPS calls to the target API need the CA bundle.
RUN apk add --no-cache ca-certificates \\
    && adduser -D -u 1001 mcpserver

COPY --from=build /out/${binary} /usr/local/bin/${binary}

${dockerLabelLines(subject, options.labels)}
${env ? env + '\n' : ''}
USER mcpserver

ENTRYPOINT ["/usr/local/bin/${binary}"]
`;
  }

  /**
   * Generate a Docker Compose file with one service. Stdio servers need an open stdin
   * (`stdin_open`), so the usual way to talk to it is `docker compose run --rm -i <service>`.
   */
  generateDockerCompose(subject: DockerSubject, options: DockerComposeOptions = {}): string {
    const serviceName = sanitizeName(options.serviceName || subject.name);
    const env = Object.entries(options.env || {}).map(([key, value]) => {
      if (!ENV_NAME.test(key)) {
        throw new Error(`Invalid environment variable name for Docker: ${JSON.stringify(key)}`);
      }
      return `      ${key}: ${JSON.stringify(oneLine(String(value)))}`;
    });
    return `# Docker Compose for the MCP server${subject.repo ? ` generated from ${subject.repo}` : ''}
# The server speaks MCP over stdio and listens on no port:
#   docker compose run --rm -i ${serviceName}

services:
  ${serviceName}:
    build:
      context: .
      dockerfile: Dockerfile
    image: ${dockerImageName(subject.name)}
    stdin_open: true
${env.length ? `    environment:\n${env.join('\n')}\n` : ''}`;
  }

  /**
   * Generate a .dockerignore that keeps local installs and secrets out of the build context.
   */
  generateDockerIgnore(): string {
    return `node_modules/
dist/
vendor/
__pycache__/
*.pyc
.venv/
.git/
.env
.env.*
*.log
`;
  }
}

/** Shared instance. */
export const dockerGenerator = new DockerGenerator();

export function generateDockerfile(
  subject: DockerSubject,
  language?: OutputLanguage,
  options?: DockerOptions
): string {
  return dockerGenerator.generateDockerfile(subject, language, options);
}

export function generateDockerCompose(subject: DockerSubject, options?: DockerComposeOptions): string {
  return dockerGenerator.generateDockerCompose(subject, options);
}

export function generateDockerIgnore(): string {
  return dockerGenerator.generateDockerIgnore();
}
