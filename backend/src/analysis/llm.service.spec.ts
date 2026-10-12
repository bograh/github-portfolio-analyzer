import { ConfigService } from '@nestjs/config';
import { LlmBudgetExceededError, LlmService } from './llm.service';
import { OpenAiTransport } from './llm/openai.transport';
import { BedrockTransport } from './llm/bedrock.transport';
import type { LlmTransport } from './llm/llm-transport';
import type { RepoContext } from './dto/analysis.dto';

jest.mock('./llm/openai.transport');
jest.mock('./llm/bedrock.transport');

const MockedOpenAiTransport = OpenAiTransport as jest.MockedClass<
  typeof OpenAiTransport
>;
const MockedBedrockTransport = BedrockTransport as jest.MockedClass<
  typeof BedrockTransport
>;

const CONTEXT: RepoContext = {
  name: 'hello-world',
  fullName: 'octocat/hello-world',
  language: 'TypeScript',
  description: 'A demo repo',
  readme: '# Hello',
  manifestFiles: [],
  sampledSourceFiles: [],
};

const VALID_JSON = JSON.stringify({
  purpose: 'demo',
  tech_stack: ['TypeScript'],
  architectural_patterns: 'modular',
  completeness: 'demo-ready',
  notable_qualities: ['tests'],
  complexity_score: 0.4,
  resume_readiness_score: 0.8,
  summary: 'A demo repo.',
  resume_bullet: 'Built a demo repo.',
});

/** ConfigService stub backed by a plain env record. */
function configFor(env: Record<string, string | number>): ConfigService {
  return {
    get: <T>(key: string): T | undefined => env[key] as T | undefined,
    getOrThrow: <T>(key: string): T => {
      const value = env[key];
      if (value === undefined || value === '') {
        throw new Error(`Missing ${key}`);
      }
      return value as T;
    },
  } as unknown as ConfigService;
}

const OPENAI_ENV = {
  LLM_BASE_URL: 'https://api.openai.com/v1',
  LLM_API_KEY: 'sk-test',
  LLM_MODEL: 'gpt-4o-mini',
};

const BEDROCK_ENV = {
  LLM_USE_BEDROCK: 'true',
  LLM_MODEL: 'us.anthropic.claude-sonnet-4-5-20250929-v1:0',
  AWS_REGION: 'us-east-1',
};

/** Make the mocked transport constructors yield a controllable instance. */
function stubTransport(
  mocked: jest.MockedClass<typeof OpenAiTransport | typeof BedrockTransport>,
  overrides: Partial<LlmTransport> = {},
): {
  complete: jest.Mock;
  isRateLimited: jest.Mock;
  isBudgetExceeded: jest.Mock;
} {
  const instance = {
    name: 'stub',
    complete: jest.fn().mockResolvedValue(VALID_JSON),
    isRateLimited: jest.fn().mockReturnValue(false),
    isBudgetExceeded: jest.fn().mockReturnValue(false),
    ...overrides,
  };
  mocked.mockImplementation(() => instance as unknown as OpenAiTransport);
  return instance as unknown as {
    complete: jest.Mock;
    isRateLimited: jest.Mock;
    isBudgetExceeded: jest.Mock;
  };
}

describe('LlmService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    stubTransport(MockedOpenAiTransport);
    stubTransport(MockedBedrockTransport);
  });

  describe('transport selection', () => {
    it('uses the OpenAI-compatible transport when LLM_USE_BEDROCK is unset', () => {
      new LlmService(configFor(OPENAI_ENV));

      expect(MockedOpenAiTransport).toHaveBeenCalledWith({
        baseUrl: 'https://api.openai.com/v1',
        apiKey: 'sk-test',
        model: 'gpt-4o-mini',
      });
      expect(MockedBedrockTransport).not.toHaveBeenCalled();
    });

    it('uses the OpenAI-compatible transport when the flag is the string "false"', () => {
      new LlmService(configFor({ ...OPENAI_ENV, LLM_USE_BEDROCK: 'false' }));

      expect(MockedOpenAiTransport).toHaveBeenCalledTimes(1);
      expect(MockedBedrockTransport).not.toHaveBeenCalled();
    });

    it('uses the Bedrock transport when the flag is true', () => {
      new LlmService(configFor(BEDROCK_ENV));

      expect(MockedBedrockTransport).toHaveBeenCalledWith({
        region: 'us-east-1',
        modelId: 'us.anthropic.claude-sonnet-4-5-20250929-v1:0',
        maxTokens: 2048,
        temperature: 0,
        accessKeyId: undefined,
        secretAccessKey: undefined,
        sessionToken: undefined,
      });
      expect(MockedOpenAiTransport).not.toHaveBeenCalled();
    });

    it('passes explicit AWS credentials and inference overrides through', () => {
      new LlmService(
        configFor({
          ...BEDROCK_ENV,
          AWS_ACCESS_KEY_ID: 'AKIA',
          AWS_SECRET_ACCESS_KEY: 'secret',
          AWS_SESSION_TOKEN: 'token',
          // Env vars are always strings — Bedrock rejects them uncoerced.
          LLM_MAX_TOKENS: '4096',
          LLM_TEMPERATURE: '0.5',
        }),
      );

      expect(MockedBedrockTransport).toHaveBeenCalledWith(
        expect.objectContaining({
          accessKeyId: 'AKIA',
          secretAccessKey: 'secret',
          sessionToken: 'token',
          maxTokens: 4096,
          temperature: 0.5,
        }),
      );
    });

    it('rejects an unparseable inference override at construction', () => {
      expect(
        () =>
          new LlmService(configFor({ ...BEDROCK_ENV, LLM_MAX_TOKENS: 'lots' })),
      ).toThrow(/Invalid number value for LLM_MAX_TOKENS/);
    });

    it('rejects an unparseable flag value at construction', () => {
      expect(
        () =>
          new LlmService(configFor({ ...OPENAI_ENV, LLM_USE_BEDROCK: 'ture' })),
      ).toThrow(/Invalid boolean value for LLM_USE_BEDROCK/);
    });

    it('fails fast when Bedrock is selected without a region', () => {
      expect(
        () =>
          new LlmService(
            configFor({ LLM_USE_BEDROCK: 'true', LLM_MODEL: 'm' }),
          ),
      ).toThrow(/AWS_REGION/);
    });
  });

  describe('analyzeRepo', () => {
    it('maps validated parsed response scores', async () => {
      const service = new LlmService(configFor(OPENAI_ENV));

      const result = await service.analyzeRepo(CONTEXT);

      expect(result.purpose).toBe('demo');
      expect(result.techStack).toEqual(['TypeScript']);
      expect(result.complexityScore).toBe(0.4);
      expect(result.resumeReadinessScore).toBe(0.8);
    });

    it('extracts JSON wrapped in prose and code fences (Bedrock has no JSON mode)', async () => {
      const transport = stubTransport(MockedBedrockTransport, {
        complete: jest
          .fn()
          .mockResolvedValue(
            `Here is the analysis:\n\`\`\`json\n${VALID_JSON}\n\`\`\`\nHope that helps!`,
          ),
      });
      const service = new LlmService(configFor(BEDROCK_ENV));

      const result = await service.analyzeRepo(CONTEXT);

      expect(transport.complete).toHaveBeenCalledTimes(1);
      expect(result.summary).toBe('A demo repo.');
    });

    it('throws when the response holds no JSON object', async () => {
      stubTransport(MockedOpenAiTransport, {
        complete: jest.fn().mockResolvedValue('I cannot help with that.'),
      });
      const service = new LlmService(configFor(OPENAI_ENV));

      await expect(service.analyzeRepo(CONTEXT)).rejects.toThrow(
        'LLM returned invalid structured output after one repair attempt',
      );
    });

    it('repairs one invalid structured response without resending repository data', async () => {
      const transport = stubTransport(MockedOpenAiTransport, {
        complete: jest
          .fn()
          .mockResolvedValueOnce('{"purpose":"missing required fields"}')
          .mockResolvedValueOnce(VALID_JSON),
      });
      const service = new LlmService(configFor(OPENAI_ENV));

      await expect(service.analyzeRepo(CONTEXT)).resolves.toMatchObject({
        purpose: 'demo',
      });

      expect(transport.complete).toHaveBeenCalledTimes(2);
      // Jest mock call tuples are intentionally untyped.
      // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
      expect(transport.complete.mock.calls[1][1]).not.toContain(
        CONTEXT.fullName,
      );
      // The repair request tells the model exactly what failed validation.
      // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
      expect(transport.complete.mock.calls[1][1]).toContain(
        'Validation errors: tech_stack',
      );
    });

    it('retries with backoff while the transport reports rate limiting', async () => {
      jest.useFakeTimers({ doNotFake: ['nextTick'] });
      const throttled = new Error('ThrottlingException');
      const transport = stubTransport(MockedBedrockTransport, {
        complete: jest
          .fn()
          .mockRejectedValueOnce(throttled)
          .mockResolvedValue(VALID_JSON),
        isRateLimited: jest.fn().mockReturnValue(true),
      });
      const service = new LlmService(configFor(BEDROCK_ENV));

      const pending = service.analyzeRepo(CONTEXT);
      await jest.advanceTimersByTimeAsync(1000);
      await expect(pending).resolves.toMatchObject({ purpose: 'demo' });

      expect(transport.complete).toHaveBeenCalledTimes(2);
      jest.useRealTimers();
    });

    it('rethrows non-rate-limit errors without retrying', async () => {
      const transport = stubTransport(MockedOpenAiTransport, {
        complete: jest.fn().mockRejectedValue(new Error('AccessDenied')),
        isRateLimited: jest.fn().mockReturnValue(false),
      });
      const service = new LlmService(configFor(OPENAI_ENV));

      await expect(service.analyzeRepo(CONTEXT)).rejects.toThrow(
        'AccessDenied',
      );
      expect(transport.complete).toHaveBeenCalledTimes(1);
    });

    it('fails fast without retrying when the budget is exhausted', async () => {
      const transport = stubTransport(MockedOpenAiTransport, {
        complete: jest
          .fn()
          .mockRejectedValue(new Error('429 ExceededBudget: over budget')),
        isRateLimited: jest.fn().mockReturnValue(true),
        isBudgetExceeded: jest.fn().mockReturnValue(true),
      });
      const service = new LlmService(configFor(OPENAI_ENV));

      await expect(service.analyzeRepo(CONTEXT)).rejects.toBeInstanceOf(
        LlmBudgetExceededError,
      );
      expect(transport.complete).toHaveBeenCalledTimes(1);
    });
  });
});
