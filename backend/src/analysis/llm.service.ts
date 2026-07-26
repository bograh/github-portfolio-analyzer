import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { RepoContext, RepoAnalysisResult } from './dto/analysis.dto';
import type { LlmTransport } from './llm/llm-transport';
import { OpenAiTransport } from './llm/openai.transport';
import { BedrockTransport } from './llm/bedrock.transport';
import { parseBooleanEnv } from '../common/parse-boolean';
import { parseNumberEnv } from '../common/parse-number';

const MAX_RETRIES = 4;
const BASE_BACKOFF_MS = 1000;

const DEFAULT_MAX_TOKENS = 2048;
const DEFAULT_TEMPERATURE = 0;

const SYSTEM_PROMPT = `You are a senior engineer assessing GitHub repositories for a developer's portfolio.
Analyze the provided repository context (README, manifests, sampled source) and respond with ONLY a JSON object of this exact shape:
{
  "purpose": string,                 // what the project does, plain English
  "tech_stack": string[],            // languages, frameworks, notable libraries
  "architectural_patterns": string,  // structure, tests, CI, organization observations
  "completeness": string,            // is it finished enough to demo/screenshot?
  "notable_qualities": string[],     // what makes it stand out
  "complexity_score": number,        // 0..1, technical sophistication
  "resume_readiness_score": number,  // 0..1, how portfolio-worthy it is
  "summary": string,                 // 2-3 sentence plain-English summary
  "resume_bullet": string            // one draft resume bullet
}
Base every judgement on evidence in the provided files. Do not invent features.`;

interface RawLlmResponse {
  purpose?: string;
  tech_stack?: string[];
  architectural_patterns?: string;
  completeness?: string;
  notable_qualities?: string[];
  complexity_score?: number;
  resume_readiness_score?: number;
  summary?: string;
  resume_bullet?: string;
}

@Injectable()
export class LlmService {
  private readonly logger = new Logger(LlmService.name);
  private readonly transport: LlmTransport;

  constructor(private readonly config: ConfigService) {
    this.transport = this.createTransport();
    this.logger.log(`LLM transport: ${this.transport.name}`);
  }

  /**
   * `LLM_USE_BEDROCK=true` routes completions through the Bedrock Converse API
   * (required for Bedrock models that expose no chat-completions endpoint);
   * otherwise requests go straight to the OpenAI-compatible endpoint.
   */
  private createTransport(): LlmTransport {
    const useBedrock = parseBooleanEnv(
      this.config.get<string>('LLM_USE_BEDROCK'),
      'LLM_USE_BEDROCK',
    );

    if (!useBedrock) {
      return new OpenAiTransport({
        baseUrl: this.config.getOrThrow<string>('LLM_BASE_URL'),
        apiKey: this.config.getOrThrow<string>('LLM_API_KEY'),
        model: this.config.getOrThrow<string>('LLM_MODEL'),
      });
    }

    return new BedrockTransport({
      region: this.config.getOrThrow<string>('AWS_REGION'),
      modelId: this.config.getOrThrow<string>('LLM_MODEL'),
      // Env values arrive as strings; Bedrock's Converse API rejects a string
      // maxTokens/temperature, so coerce before handing them to the SDK.
      maxTokens: parseNumberEnv(
        this.config.get('LLM_MAX_TOKENS'),
        'LLM_MAX_TOKENS',
        DEFAULT_MAX_TOKENS,
      ),
      temperature: parseNumberEnv(
        this.config.get('LLM_TEMPERATURE'),
        'LLM_TEMPERATURE',
        DEFAULT_TEMPERATURE,
      ),
      accessKeyId: this.config.get<string>('AWS_ACCESS_KEY_ID'),
      secretAccessKey: this.config.get<string>('AWS_SECRET_ACCESS_KEY'),
      sessionToken: this.config.get<string>('AWS_SESSION_TOKEN'),
    });
  }

  async analyzeRepo(context: RepoContext): Promise<RepoAnalysisResult> {
    const userPrompt = this.buildUserPrompt(context);
    const raw = await this.callWithRetry(userPrompt);

    let parsed: RawLlmResponse;
    try {
      parsed = JSON.parse(extractJsonObject(raw)) as RawLlmResponse;
    } catch {
      throw new Error('LLM returned invalid JSON');
    }

    return {
      purpose: parsed.purpose ?? '',
      techStack: parsed.tech_stack ?? [],
      architecturalPatterns: parsed.architectural_patterns ?? null,
      completeness: parsed.completeness ?? null,
      notableQualities: parsed.notable_qualities ?? [],
      complexityScore: clamp01(parsed.complexity_score),
      resumeReadinessScore: clamp01(parsed.resume_readiness_score),
      summary: parsed.summary ?? '',
      resumeBullet: parsed.resume_bullet ?? '',
      raw: parsed,
    };
  }

  private async callWithRetry(userPrompt: string): Promise<string> {
    let lastError: Error = new Error('LLM request failed');

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      try {
        return await this.transport.complete(SYSTEM_PROMPT, userPrompt);
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        if (!this.transport.isRateLimited(error) || attempt === MAX_RETRIES) {
          throw lastError;
        }
        const backoff = BASE_BACKOFF_MS * 2 ** attempt;
        this.logger.warn(
          `LLM rate-limited, retrying in ${backoff}ms (attempt ${attempt + 1}/${MAX_RETRIES})`,
        );
        await sleep(backoff);
      }
    }

    throw lastError;
  }

  private buildUserPrompt(context: RepoContext): string {
    const parts: string[] = [
      `Repository: ${context.fullName}`,
      `Primary language: ${context.language ?? 'unknown'}`,
      `Description: ${context.description ?? '(none)'}`,
      '',
      '## README',
      context.readme ?? '(no README)',
    ];

    if (context.manifestFiles.length > 0) {
      parts.push('', '## Manifest / config / entry-point files');
      for (const file of context.manifestFiles) {
        parts.push(`### ${file.path}`, '```', file.content, '```');
      }
    }

    if (context.sampledSourceFiles.length > 0) {
      parts.push('', '## Sampled source files');
      for (const file of context.sampledSourceFiles) {
        parts.push(`### ${file.path}`, '```', file.content, '```');
      }
    }

    return parts.join('\n');
  }
}

/**
 * Pull the JSON object out of a raw completion. Providers without a native JSON
 * mode (most Bedrock models) tend to wrap the object in markdown fences or a
 * sentence of preamble; strict JSON passes through untouched.
 */
function extractJsonObject(raw: string): string {
  const trimmed = raw.trim();
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start === -1 || end === -1 || end < start) return trimmed || '{}';
  return trimmed.slice(start, end + 1);
}

function clamp01(value: number | undefined): number {
  if (typeof value !== 'number' || Number.isNaN(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
