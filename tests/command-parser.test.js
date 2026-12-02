import { describe, test, expect } from 'bun:test';
import { createCommandParser } from '../communication/command-parser.js';

describe('CommandParser', () => {
  const parser = createCommandParser();

  test('parses built-in commands with typed arguments', () => {
    const res = parser.parse('!mine iron_ore 12', 'Steve');
    expect(res).toMatchObject({
      type: 'command',
      command: 'mine',
      args: { block: 'iron_ore', count: 12 },
      username: 'Steve',
    });
  });

  test('joins all arguments for !say', () => {
    const res = parser.parse('!say hola mundo cruel', 'Alex');
    expect(res).toMatchObject({
      type: 'command',
      command: 'say',
      args: { message: 'hola mundo cruel' },
    });
  });

  test('treats unknown !command as natural language', () => {
    const res = parser.parse('!dance around', 'Steve');
    expect(res).toMatchObject({
      type: 'natural',
      content: 'dance around',
      username: 'Steve',
    });
  });

  test('detects natural language addressing by bot name', () => {
    const res = parser.parse('Claw, protege la aldea', 'Steve');
    expect(res).toMatchObject({
      type: 'natural',
      content: 'protege la aldea',
      username: 'Steve',
    });
  });

  test('ignores messages not addressed to the bot', () => {
    expect(parser.parse('hola a todos', 'Steve')).toBeNull();
  });
});
