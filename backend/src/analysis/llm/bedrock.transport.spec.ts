import {
  BedrockRuntimeClient,
  ConverseCommand,
} from '@aws-sdk/client-bedrock-runtime';
import { BedrockTransport } from './bedrock.transport';

jest.mock('@aws-sdk/client-bedrock-runtime', () => {
  const send = jest.fn();
  return {
    BedrockRuntimeClient: jest.fn().mockImplementation(() => ({ send })),
    ConverseCommand: jest
      .fn()
      .mockImplementation((input: unknown) => ({ input })),
    __send: send,
  };
});

type ClientConfig = ConstructorParameters<typeof BedrockRuntimeClient>[0];
type ConverseInput = ConstructorParameters<typeof ConverseCommand>[0];

const MockedClient = BedrockRuntimeClient as unknown as jest.Mock<
  unknown,
  [ClientConfig]
>;
const MockedConverseCommand = ConverseCommand as unknown as jest.Mock<
  unknown,
  [ConverseInput]
>;
const { __send: send } = jest.requireMock<{ __send: jest.Mock }>(
  '@aws-sdk/client-bedrock-runtime',
);

const OPTIONS = {
  region: 'eu-west-1',
  modelId: 'us.anthropic.claude-sonnet-4-5-20250929-v1:0',
  maxTokens: 1024,
  temperature: 0,
};

describe('BedrockTransport', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    send.mockResolvedValue({
      output: { message: { content: [{ text: '{"ok":true}' }] } },
    });
  });

  it('sends a Converse request with the system prompt and inference config', async () => {
    const transport = new BedrockTransport(OPTIONS);

    const text = await transport.complete('system rules', 'user context');

    expect(MockedClient).toHaveBeenCalledWith(
      expect.objectContaining({ region: 'eu-west-1' }),
    );

    const input = MockedConverseCommand.mock.calls[0][0];
    const systemBlock = input.system?.[0];
    expect(input.modelId).toBe(OPTIONS.modelId);
    expect(input.system).toHaveLength(1);
    expect(
      systemBlock && 'text' in systemBlock ? systemBlock.text : '',
    ).toContain('system rules');
    expect(input.messages).toEqual([
      { role: 'user', content: [{ text: 'user context' }] },
    ]);
    expect(input.inferenceConfig).toEqual({ maxTokens: 1024, temperature: 0 });
    expect(text).toBe('{"ok":true}');
  });

  it('leaves credentials to the default AWS chain when none are configured', () => {
    new BedrockTransport(OPTIONS);

    expect(MockedClient.mock.calls[0][0]).not.toHaveProperty('credentials');
  });

  it('uses static credentials when both key id and secret are set', () => {
    new BedrockTransport({
      ...OPTIONS,
      accessKeyId: 'AKIA',
      secretAccessKey: 'secret',
      sessionToken: 'token',
    });

    expect(MockedClient.mock.calls[0][0]).toMatchObject({
      credentials: {
        accessKeyId: 'AKIA',
        secretAccessKey: 'secret',
        sessionToken: 'token',
      },
    });
  });

  it('ignores a lone access key id so the default chain still applies', () => {
    new BedrockTransport({ ...OPTIONS, accessKeyId: 'AKIA' });

    expect(MockedClient.mock.calls[0][0]).not.toHaveProperty('credentials');
  });

  it('concatenates multiple text blocks and ignores non-text blocks', async () => {
    send.mockResolvedValue({
      output: {
        message: {
          content: [
            { reasoningContent: { reasoningText: { text: 'thinking' } } },
            { text: '{"a":1,' },
            { text: '"b":2}' },
          ],
        },
      },
    });

    await expect(
      new BedrockTransport(OPTIONS).complete('s', 'u'),
    ).resolves.toBe('{"a":1,"b":2}');
  });

  it('returns an empty string when the response carries no content', async () => {
    send.mockResolvedValue({});

    await expect(
      new BedrockTransport(OPTIONS).complete('s', 'u'),
    ).resolves.toBe('');
  });

  describe('isRateLimited', () => {
    const transport = () => new BedrockTransport(OPTIONS);

    it.each([
      'ThrottlingException',
      'TooManyRequestsException',
      'ModelTimeoutException',
      'ServiceUnavailableException',
    ])('treats %s as retryable', (name) => {
      expect(
        transport().isRateLimited(Object.assign(new Error(name), { name })),
      ).toBe(true);
    });

    it('treats an HTTP 429 as retryable', () => {
      expect(
        transport().isRateLimited({ $metadata: { httpStatusCode: 429 } }),
      ).toBe(true);
    });

    it.each([
      ['AccessDeniedException', { name: 'AccessDeniedException' }],
      ['ValidationException', { name: 'ValidationException' }],
      ['a 500 response', { $metadata: { httpStatusCode: 500 } }],
      ['a non-object', 'boom'],
      ['null', null],
    ])('does not retry %s', (_label, error) => {
      expect(transport().isRateLimited(error)).toBe(false);
    });
  });
});
