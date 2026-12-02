// ClawCraft - LLM Interface
// Abstraction over any LLM provider (Anthropic, OpenAI, local)

import { createLogger } from '../utils/logger.js';

const log = createLogger('LLM');

const DEFAULT_TIMEOUT_MS = 30000;
const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_RETRY_BASE_DELAY_MS = 500;

function isRetryableStatus(status) {
  return status === 408 || status === 429 || (status >= 500 && status <= 599);
}

function isRetryableError(err) {
  if (typeof err?.status === 'number') {
    return isRetryableStatus(err.status);
  }
  return err?.name === 'TimeoutError' || err?.name === 'AbortError' || err instanceof TypeError;
}

export function createLLMInterface(llmConfig) {
  const {
    provider,
    model,
    apiKey,
    baseUrl,
    maxTokens,
    temperature,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    maxRetries = DEFAULT_MAX_RETRIES,
    retryBaseDelayMs = DEFAULT_RETRY_BASE_DELAY_MS,
    fetchImpl = fetch,
  } = llmConfig;

  let totalTokensUsed = 0;
  let callCount = 0;

  async function fetchWithTimeout(url, init, reqTimeoutMs) {
    const signal = reqTimeoutMs > 0 ? AbortSignal.timeout(reqTimeoutMs) : undefined;
    return await fetchImpl(url, { ...init, signal });
  }

  /**
   * Send a prompt to the LLM and get a response
   */
  async function ask(messages, options = {}) {
    const {
      systemPrompt = null,
      maxResponseTokens = maxTokens,
      temp = temperature,
      jsonMode = false,
      reqTimeoutMs = timeoutMs,
    } = options;

    callCount++;
    const startTime = performance.now();

    const executeProvider = async () => {
      switch (provider) {
        case 'anthropic':
          return await callAnthropic(messages, { systemPrompt, maxResponseTokens, temp, reqTimeoutMs });
        case 'openai':
          return await callOpenAI(messages, { systemPrompt, maxResponseTokens, temp, jsonMode, reqTimeoutMs });
        case 'local':
          return await callLocal(messages, { systemPrompt, maxResponseTokens, temp, reqTimeoutMs });
        default:
          throw new Error(`Unknown LLM provider: ${provider}`);
      }
    };

    let lastError;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const response = await executeProvider();
        const elapsed = Math.round(performance.now() - startTime);
        totalTokensUsed += response.tokensUsed ?? 0;

        log.debug(`LLM response (${elapsed}ms, ~${response.tokensUsed ?? '?'} tokens)`);

        return response;
      } catch (err) {
        lastError = err;
        const canRetry = attempt < maxRetries && isRetryableError(err);
        if (!canRetry) {
          log.error(`LLM call failed: ${err.message}`);
          throw err;
        }
        const delay = retryBaseDelayMs * (2 ** attempt);
        log.warn(`LLM call attempt ${attempt + 1} failed (${err.message}), retrying in ${delay}ms...`);
        if (delay > 0) {
          await new Promise((r) => setTimeout(r, delay));
        }
      }
    }

    throw lastError;
  }

  async function callAnthropic(messages, opts) {
    const url = baseUrl || 'https://api.anthropic.com/v1/messages';

    const body = {
      model,
      max_tokens: opts.maxResponseTokens,
      temperature: opts.temp,
      messages: messages.map(m => ({
        role: m.role,
        content: m.content,
      })),
    };

    if (opts.systemPrompt) {
      body.system = opts.systemPrompt;
    }

    const res = await fetchWithTimeout(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify(body),
    }, opts.reqTimeoutMs);

    if (!res.ok) {
      const error = await res.text();
      const err = new Error(`Anthropic API error (${res.status}): ${error}`);
      err.status = res.status;
      throw err;
    }

    const data = await res.json();

    return {
      content: data.content[0]?.text ?? '',
      tokensUsed: (data.usage?.input_tokens ?? 0) + (data.usage?.output_tokens ?? 0),
      stopReason: data.stop_reason,
    };
  }

  async function callOpenAI(messages, opts) {
    const url = baseUrl || 'https://api.openai.com/v1/chat/completions';

    const formattedMessages = [];
    if (opts.systemPrompt) {
      formattedMessages.push({ role: 'system', content: opts.systemPrompt });
    }
    formattedMessages.push(...messages);

    const body = {
      model,
      messages: formattedMessages,
      max_tokens: opts.maxResponseTokens,
      temperature: opts.temp,
    };

    if (opts.jsonMode) {
      body.response_format = { type: 'json_object' };
    }

    const res = await fetchWithTimeout(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
    }, opts.reqTimeoutMs);

    if (!res.ok) {
      const error = await res.text();
      const err = new Error(`OpenAI API error (${res.status}): ${error}`);
      err.status = res.status;
      throw err;
    }

    const data = await res.json();

    return {
      content: data.choices[0]?.message?.content ?? '',
      tokensUsed: data.usage?.total_tokens ?? 0,
      stopReason: data.choices[0]?.finish_reason,
    };
  }

  async function callLocal(messages, opts) {
    const url = baseUrl || 'http://localhost:11434/api/chat';

    const formattedMessages = [];
    if (opts.systemPrompt) {
      formattedMessages.push({ role: 'system', content: opts.systemPrompt });
    }
    formattedMessages.push(...messages);

    const res = await fetchWithTimeout(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages: formattedMessages,
        stream: false,
        options: {
          temperature: opts.temp,
          num_predict: opts.maxResponseTokens,
        },
      }),
    }, opts.reqTimeoutMs);

    if (!res.ok) {
      const err = new Error(`Local LLM error (${res.status})`);
      err.status = res.status;
      throw err;
    }

    const data = await res.json();

    return {
      content: data.message?.content ?? '',
      tokensUsed: (data.eval_count ?? 0) + (data.prompt_eval_count ?? 0),
      stopReason: 'stop',
    };
  }

  function getStats() {
    return Object.freeze({
      provider,
      model,
      callCount,
      totalTokensUsed,
    });
  }

  return Object.freeze({
    ask,
    getStats,
  });
}

export default createLLMInterface;
