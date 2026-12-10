import { NextRequest, NextResponse } from 'next/server';
import { generateFromGithub } from '@nirholas/github-to-mcp';
import { buildConversionPayload } from '@/lib/convert-payload';
import { describeConversionError } from '@/lib/convert-stream';

export async function POST(request: NextRequest) {
  try {
    const { url } = await request.json();

    if (!url || typeof url !== 'string') {
      return NextResponse.json(
        { error: 'GitHub URL is required' },
        { status: 400 }
      );
    }

    // Validate GitHub URL
    const githubPattern = /^https?:\/\/(www\.)?github\.com\/[\w-]+\/[\w.-]+/;
    if (!githubPattern.test(url)) {
      return NextResponse.json(
        { error: 'Invalid GitHub URL format' },
        { status: 400 }
      );
    }

    // Generate MCP tools
    const result = await generateFromGithub(url, {
      sources: ['readme', 'openapi', 'code'],
      githubToken: process.env.GITHUB_TOKEN,
    });

    return NextResponse.json(buildConversionPayload(result));
  } catch (error) {
    console.error('Conversion error:', error);
    
    const message = error instanceof Error ? error.message : 'Conversion failed';
    const { code, error: text, status } = describeConversionError(message);
    return NextResponse.json({ error: text, code }, { status });
  }
}
