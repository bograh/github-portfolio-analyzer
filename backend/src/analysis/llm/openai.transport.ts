import OpenAI from 'openai';
import type { LlmTransport } from './llm-transport';

export interface OpenAiTransportOptions {
  baseUrl: string;
  apiKey: string;
  model: string;
}

/**
 * Any OpenAI-compatible `/v1/chat/completions` endpoint (OpenAI itself,
 * OpenRouter, Groq, vLLM, Ollama, …). Uses native JSON mode via
 * `response_format`, which such endpoints are expected to support.
 */
export class OpenAiTransport implements LlmTransport {
  readonly name = 'openai-compatible';

  private readonly client: OpenAI;
  private readonly model: string;

  constructor(options: OpenAiTransportOptions) {
    this.client = new OpenAI({
      baseURL: options.baseUrl,
      apiKey: options.apiKey,
    });
    this.model = options.model;
  }

  async complete(systemPrompt: string, userPrompt: string): Promise<string> {
    const completion = await this.client.chat.completions.create({
      model: this.model,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    });

    return completion.choices[0]?.message?.content ?? '';
  }

  isRateLimited(error: unknown): boolean {
    return (
      error instanceof OpenAI.APIError &&
      error.status === 429 &&
      !this.isBudgetExceeded(error)
    );
  }

  /**
   * Proxies such as LiteLLM report an exhausted spend budget as a 429
   * (`ExceededBudget` / `budget_exceeded`); OpenAI itself uses
   * `insufficient_quota`.
   */
  isBudgetExceeded(error: unknown): boolean {
    if (!(error instanceof OpenAI.APIError)) return false;
    const haystack = [error.code, error.type, error.message].join(' ');
    return /budget|insufficient_quota/i.test(haystack);
  }
}
