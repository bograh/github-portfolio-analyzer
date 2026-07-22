import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import OpenAI from 'openai';
import type { RepoContext, RepoAnalysisResult } from './dto/analysis.dto';

const MAX_RETRIES = 4;
const BASE_BACKOFF_MS = 1000;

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
  private readonly client: OpenAI;
  private readonly model: string;

  constructor(private readonly config: ConfigService) {
    this.client = new OpenAI({
      baseURL: this.config.getOrThrow<string>('LLM_BASE_URL'),
      apiKey: this.config.getOrThrow<string>('LLM_API_KEY'),
    });
    this.model = this.config.getOrThrow<string>('LLM_MODEL');
  }

  async analyzeRepo(context: RepoContext): Promise<RepoAnalysisResult> {
    const userPrompt = this.buildUserPrompt(context);

    const completion = await this.callWithRetry(userPrompt);
    const raw = completion.choices[0]?.message?.content ?? '{}';

    let parsed: RawLlmResponse;
    try {
      parsed = JSON.parse(raw) as RawLlmResponse;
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

  private async callWithRetry(
    userPrompt: string,
  ): Promise<OpenAI.Chat.Completions.ChatCompletion> {
    let lastError: Error = new Error('LLM request failed');

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      try {
        return await this.client.chat.completions.create({
          model: this.model,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: userPrompt },
          ],
        });
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        const status: number | undefined =
          error instanceof OpenAI.APIError
            ? (error.status as number | undefined)
            : undefined;
        if (status !== 429 || attempt === MAX_RETRIES) {
          throw lastError;
        }
        const backoff = BASE_BACKOFF_MS * 2 ** attempt;
        this.logger.warn(
          `LLM rate-limited (429), retrying in ${backoff}ms (attempt ${attempt + 1}/${MAX_RETRIES})`,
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

function clamp01(value: number | undefined): number {
  if (typeof value !== 'number' || Number.isNaN(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
