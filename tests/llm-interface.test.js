import { describe, test, expect } from 'bun:test';
import { createLLMInterface } from '../consciousness/llm-interface.js';

describe('LLMInterface', () => {
  test('retries on 429/5xx and succeeds on subsequent attempt', async () => {
    let calls = 0;
    const mockFetch = async () => {
      calls++;
      if (calls === 1) {
        return new Response('rate limited', { status: 429 });
      }
      return new Response(
        JSON.stringify({
          content: [{ text: 'hello' }],
          usage: { input_tokens: 10, output_tokens: 5 },
          stop_reason: 'end_turn',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };

    const llm = createLLMInterface({
      provider: 'anthropic',
      model: 'test-model',
      apiKey: 'test-key',
      maxTokens: 256,
      temperature: 0.5,
      maxRetries: 2,
      retryBaseDelayMs: 0,
      fetchImpl: mockFetch,
    });

    const res = await llm.ask([{ role: 'user', content: 'hi' }]);
    expect(calls).toBe(2);
    expect(res.content).toBe('hello');
    expect(res.tokensUsed).toBe(15);
    expect(llm.getStats().totalTokensUsed).toBe(15);
  });

  test('does not retry on 401 client error', async () => {
    let calls = 0;
    const mockFetch = async () => {
      calls++;
      return new Response('unauthorized', { status: 401 });
    };

    const llm = createLLMInterface({
      provider: 'openai',
      model: 'test-model',
      apiKey: 'bad-key',
      maxTokens: 256,
      temperature: 0.5,
      maxRetries: 3,
      retryBaseDelayMs: 0,
      fetchImpl: mockFetch,
    });

    await expect(llm.ask([{ role: 'user', content: 'hi' }])).rejects.toThrow('OpenAI API error (401)');
    expect(calls).toBe(1);
  });

  test('supports local provider response shape', async () => {
    const mockFetch = async () =>
      new Response(
        JSON.stringify({
          message: { content: 'local ok' },
          eval_count: 7,
          prompt_eval_count: 13,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );

    const llm = createLLMInterface({
      provider: 'local',
      model: 'llama3',
      maxTokens: 128,
      temperature: 0.2,
      retryBaseDelayMs: 0,
      fetchImpl: mockFetch,
    });

    const res = await llm.ask([{ role: 'user', content: 'ping' }], { systemPrompt: 'sys' });
    expect(res).toEqual({ content: 'local ok', tokensUsed: 20, stopReason: 'stop' });
  });
});
