import { describe, test, expect } from 'bun:test';
import { Glob } from 'bun';
import { join } from 'path';

const ROOT = join(import.meta.dir, '..');

describe('Module smoke imports', () => {
  test('all source modules import without syntax or export errors', async () => {
    const glob = new Glob('**/*.js');
    const failures = [];

    for await (const file of glob.scan({ cwd: ROOT, onlyFiles: true })) {
      if (
        file.startsWith('node_modules/') ||
        file.startsWith('tests/') ||
        file === 'index.js'
      ) {
        continue;
      }

      try {
        await import(join(ROOT, file));
      } catch (err) {
        failures.push(`${file}: ${err.name}: ${err.message}`);
      }
    }

    expect(failures).toEqual([]);
  });
});
