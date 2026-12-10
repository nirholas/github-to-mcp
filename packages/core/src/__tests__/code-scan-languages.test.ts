/**
 * Which source languages the repository scan reads, and why the Go, Java and Rust
 * extractors are not among them. The README says the same; this keeps it true.
 */
import { describe, it, expect } from 'vitest';
import { CodeExtractor } from '../code-extractor';
import { GithubToMcpGenerator } from '../index';

type Internals = {
  github: { searchFiles(owner: string, repo: string, pattern: RegExp, depth: number): Promise<unknown[]> };
  extractFromCode(owner: string, repo: string): Promise<unknown[]>;
};

const fixtures = {
  'main.go': `package main

import "github.com/gin-gonic/gin"

// GetUser returns a user by id.
func GetUser(c *gin.Context) {}

func main() {
	r := gin.Default()
	r.GET("/users/:id", GetUser)
}
`,
  'UserController.java': `package demo;
import org.springframework.web.bind.annotation.*;
@RestController
public class UserController {
  /** Finds a user. */
  @GetMapping("/users/{id}")
  public String find(@PathVariable String id) { return id; }
}
`,
  'main.rs': `use actix_web::{get, web, HttpResponse};
/// Get a user.
#[get("/users/{id}")]
async fn get_user(path: web::Path<String>) -> HttpResponse { HttpResponse::Ok().finish() }
`,
};

describe('repository code scan', () => {
  it('reads only TypeScript, JavaScript and Python files', async () => {
    const generator = new GithubToMcpGenerator() as unknown as Internals;
    let pattern: RegExp | undefined;
    generator.github.searchFiles = async (_owner, _repo, requested) => {
      pattern = requested;
      return [];
    };
    await generator.extractFromCode('acme', 'widgets');

    for (const file of ['src/api.ts', 'index.js', 'server.py']) {
      expect(pattern!.test(file), file).toBe(true);
    }
    for (const file of Object.keys(fixtures)) {
      expect(pattern!.test(file), file).toBe(false);
    }
  });
});

describe('Go, Java and Rust extractors', () => {
  it('find tools but give them no handler code, so they stay out of the scan until they can', async () => {
    const extractor = new CodeExtractor();
    for (const [file, source] of Object.entries(fixtures)) {
      const found = await extractor.extract(source, file);
      expect(found.length, `${file} yields tools`).toBeGreaterThan(0);
      for (const tool of found) {
        expect(tool.implementation, `${file}: ${tool.name}`).toBeUndefined();
      }
    }
  });
});
