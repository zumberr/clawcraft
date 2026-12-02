import { describe, test, expect } from 'bun:test';
import { createEventBus } from '../core/event-bus.js';
import { createAgenticLoop } from '../consciousness/agentic-loop.js';

describe('AgenticLoop', () => {
  function createHarness(responses) {
    let idx = 0;
    const llm = {
      async ask() {
        const content = responses[idx++] ?? '{"finished": true, "result": "done"}';
        return { content, tokensUsed: 10 };
      },
    };
    const promptBuilder = {
      buildAgenticSystemPrompt: () => 'system',
      buildAgenticGoalPrompt: (g) => `goal:${g}`,
    };
    const executed = [];
    const toolRegistry = {
      getTools: () => [{ name: 'look_around', description: 'look', parameters: {} }],
      async execute(name, params) {
        executed.push({ name, params });
        return { success: true, data: { ok: true } };
      },
      formatObservation: (name) => `${name}:ok`,
    };
    const bus = createEventBus();
    const loop = createAgenticLoop(llm, promptBuilder, toolRegistry, bus, {});
    return { loop, bus, executed };
  }

  test('executes tool steps and finishes cleanly', async () => {
    const { loop, executed } = createHarness([
      '{"thought": "check surroundings", "tool": "look_around", "params": {"radius": 8}}',
      '{"thought": "done", "finished": true, "result": "all clear"}',
    ]);

    const res = await loop.run('survey area', {}, { stepDelay: 0 });
    expect(res.success).toBe(true);
    expect(res.result).toBe('all clear');
    expect(res.steps).toBe(2);
    expect(executed).toEqual([{ name: 'look_around', params: { radius: 8 } }]);
  });

  test('retries once when LLM returns invalid JSON', async () => {
    const { loop } = createHarness([
      'not valid json at all',
      '```json\n{"thought": "fixed", "finished": true, "result": "recovered"}\n```',
    ]);

    const res = await loop.run('recover json', {}, { stepDelay: 0 });
    expect(res.success).toBe(true);
    expect(res.result).toBe('recovered');
  });

  test('interrupts when instinct:flee fires on bus', async () => {
    const { loop, bus } = createHarness([
      '{"thought": "step 1", "tool": "look_around", "params": {}}',
      '{"thought": "step 2", "tool": "look_around", "params": {}}',
    ]);

    bus.on('agentic:step', () => {
      bus.emit('instinct:flee', {});
    });

    const res = await loop.run('dangerous task', {}, { stepDelay: 0 });
    expect(res.success).toBe(false);
    expect(res.reason).toBe('interrupted');
  });
});
