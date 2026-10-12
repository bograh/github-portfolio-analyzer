import {
  BedrockRuntimeClient,
  ConverseCommand,
} from '@aws-sdk/client-bedrock-runtime';
import type { LlmTransport } from './llm-transport';

export interface BedrockTransportOptions {
  region: string;
  modelId: string;
  maxTokens: number;
  temperature: number;
  /** Optional static credentials; omitted means the default AWS credential chain. */
  accessKeyId?: string;
  secretAccessKey?: string;
  sessionToken?: string;
}

/** Bedrock throttle/capacity errors worth retrying with backoff. */
const RETRYABLE_ERROR_NAMES = new Set([
  'ThrottlingException',
  'TooManyRequestsException',
  'ModelTimeoutException',
  'ServiceUnavailableException',
]);

/**
 * AWS Bedrock via the native Converse API.
 *
 * Converse works with every Bedrock text model, including the ones that expose
 * no OpenAI-compatible `/v1/chat/completions` endpoint. The trade-off is that
 * it has no portable JSON mode, so the JSON-only instruction is appended to the
 * system prompt and `LlmService` extracts the object from the response text.
 */
export class BedrockTransport implements LlmTransport {
  readonly name = 'aws-bedrock';

  private readonly client: BedrockRuntimeClient;
  private readonly modelId: string;
  private readonly maxTokens: number;
  private readonly temperature: number;

  constructor(options: BedrockTransportOptions) {
    this.client = new BedrockRuntimeClient({
      region: options.region,
      // Only override the default credential chain (IAM role, shared profile,
      // env vars) when explicit keys were configured.
      ...(options.accessKeyId && options.secretAccessKey
        ? {
            credentials: {
              accessKeyId: options.accessKeyId,
              secretAccessKey: options.secretAccessKey,
              sessionToken: options.sessionToken,
            },
          }
        : {}),
    });
    this.modelId = options.modelId;
    this.maxTokens = options.maxTokens;
    this.temperature = options.temperature;
  }

  async complete(systemPrompt: string, userPrompt: string): Promise<string> {
    const response = await this.client.send(
      new ConverseCommand({
        modelId: this.modelId,
        system: [
          {
            text: `${systemPrompt}\n\nRespond with the JSON object only — no prose, no markdown code fences.`,
          },
        ],
        messages: [{ role: 'user', content: [{ text: userPrompt }] }],
        inferenceConfig: {
          maxTokens: this.maxTokens,
          temperature: this.temperature,
        },
      }),
    );

    // Some models (e.g. reasoning variants) emit several blocks; keep the text.
    return (response.output?.message?.content ?? [])
      .map((block) => block.text ?? '')
      .join('')
      .trim();
  }

  isRateLimited(error: unknown): boolean {
    if (typeof error !== 'object' || error === null) return false;

    const { name, $metadata } = error as {
      name?: string;
      $metadata?: { httpStatusCode?: number };
    };

    return (
      (name !== undefined && RETRYABLE_ERROR_NAMES.has(name)) ||
      $metadata?.httpStatusCode === 429
    );
  }

  isBudgetExceeded(): boolean {
    return false;
  }
}
