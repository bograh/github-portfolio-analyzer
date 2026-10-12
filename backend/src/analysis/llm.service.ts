import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import type { RepoContext, RepoAnalysisResult } from './dto/analysis.dto';
import type { LlmTransport } from './llm/llm-transport';
import { OpenAiTransport } from './llm/openai.transport';
import { BedrockTransport } from './llm/bedrock.transport';
import { parseBooleanEnv } from '../common/parse-boolean';
import { parseNumberEnv } from '../common/parse-number';
import { parseAnalysisOutput } from './llm/analysis-output.schema';
import { PromptBuilder } from './llm/prompt-builder';

const MAX_RETRIES = 4;
const BASE_BACKOFF_MS = 1000;

const DEFAULT_MAX_TOKENS = 2048;
const DEFAULT_TEMPERATURE = 0;
const DEFAULT_MAX_FILE_BYTES = 40_000;
const DEFAULT_MAX_PROMPT_BYTES = 400_000;
const REPAIR_SYSTEM_PROMPT = `You repair structured analysis output. Return ONLY a JSON object that conforms to the requested analysis schema. Do not include markdown or explanation.`;
const REPAIR_USER_PROMPT =
  'The previous output was invalid. Return a complete JSON analysis object with every required field, using only the schema requested by the system prompt. Fix every validation error listed below and keep everything else unchanged.';

export class LlmOutputError extends Error {
  constructor() {
    super('LLM returned invalid structured output after one repair attempt');
    this.name = 'LlmOutputError';
  }
}

/** The provider account is out of budget; retrying will not help. */
export class LlmBudgetExceededError extends Error {
  constructor(cause: Error) {
    super(`LLM budget exceeded: ${cause.message}`, { cause });
    this.name = 'LlmBudgetExceededError';
  }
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
    const startedAt = Date.now();
    const prompt = new PromptBuilder(
      positiveIntegerEnv(
        this.config.get('LLM_MAX_FILE_BYTES'),
        'LLM_MAX_FILE_BYTES',
        DEFAULT_MAX_FILE_BYTES,
      ),
      positiveIntegerEnv(
        this.config.get('LLM_MAX_PROMPT_BYTES'),
        'LLM_MAX_PROMPT_BYTES',
        DEFAULT_MAX_PROMPT_BYTES,
      ),
    ).build(context);
    const raw = await this.callWithRetry(
      prompt.systemPrompt,
      prompt.userPrompt,
    );

    const first = parseResult(raw);
    if (first.ok) return this.withProvenance(first.value, startedAt, false);

    this.logger.warn(
      `LLM output failed validation: ${first.error}. Raw output: ${truncateForLog(raw)}`,
    );

    const repaired = await this.callWithRetry(
      REPAIR_SYSTEM_PROMPT,
      [
        REPAIR_USER_PROMPT,
        '',
        `Validation errors: ${first.error}`,
        '',
        'Previous invalid output:',
        truncateForRepair(raw),
      ].join('\n'),
    );
    const parsed = parseResult(repaired);
    if (!parsed.ok) {
      this.logger.warn(
        `LLM repair output also failed validation: ${parsed.error}. Raw output: ${truncateForLog(repaired)}`,
      );
      throw new LlmOutputError();
    }
    return this.withProvenance(parsed.value, startedAt, true);
  }

  private withProvenance(
    result: Omit<RepoAnalysisResult, 'provenance'>,
    startedAt: number,
    repaired: boolean,
  ): RepoAnalysisResult {
    return {
      ...result,
      provenance: {
        provider: this.transport.name,
        model: this.config.getOrThrow<string>('LLM_MODEL'),
        promptVersion: 'prompt-v1',
        outputSchemaVersion: 'analysis-output-v1',
        scoringVersion: 'scoring-v1',
        latencyMs: Date.now() - startedAt,
        inputTokens: null,
        outputTokens: null,
        repaired,
      },
    };
  }

  private async callWithRetry(
    systemPrompt: string,
    userPrompt: string,
  ): Promise<string> {
    let lastError: Error = new Error('LLM request failed');

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      try {
        return await this.transport.complete(systemPrompt, userPrompt);
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        if (this.transport.isBudgetExceeded(error)) {
          throw new LlmBudgetExceededError(lastError);
        }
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
}

type ParseResult =
  | { ok: true; value: Omit<RepoAnalysisResult, 'provenance'> }
  | { ok: false; error: string };

function parseResult(raw: string): ParseResult {
  try {
    const parsed: unknown = JSON.parse(extractJsonObject(raw));
    return { ok: true, value: { ...parseAnalysisOutput(parsed), raw: parsed } };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return {
        ok: false,
        error: error.issues
          .map(
            (issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`,
          )
          .join('; '),
      };
    }
    return {
      ok: false,
      error: `invalid JSON: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

const LOG_SNIPPET_LENGTH = 1_000;
const REPAIR_SNIPPET_LENGTH = 8_000;

function truncateForLog(raw: string): string {
  const snippet = raw.slice(0, LOG_SNIPPET_LENGTH);
  return raw.length > LOG_SNIPPET_LENGTH
    ? `${snippet}... [truncated, ${raw.length} chars total]`
    : snippet;
}

function truncateForRepair(raw: string): string {
  const snippet = raw.slice(0, REPAIR_SNIPPET_LENGTH);
  return raw.length > REPAIR_SNIPPET_LENGTH
    ? `${snippet}... [truncated]`
    : snippet;
}

function positiveIntegerEnv(
  value: unknown,
  key: string,
  fallback: number,
): number {
  const parsed = parseNumberEnv(value, key, fallback);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${key} must be a positive integer`);
  }
  return parsed;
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

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
