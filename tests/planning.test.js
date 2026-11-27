import { describe, test, expect } from 'bun:test';
import { createEventBus } from '../core/event-bus.js';
import { createGoalManager, GoalSource, GoalStatus } from '../planning/goal-manager.js';
import { createTaskQueue } from '../planning/task-queue.js';

describe('GoalManager', () => {
  test('orders goals by priority and manages lifecycle', () => {
    const bus = createEventBus();
    const gm = createGoalManager(bus);

    const lowId = gm.addGoal({ name: 'explore', priority: 0.3, source: GoalSource.AUTONOMOUS });
    const highId = gm.addGoal({ name: 'eat_food', priority: 0.9, source: GoalSource.INSTINCT });

    expect(gm.getTopGoal().id).toBe(highId);

    gm.activateGoal(highId);
    expect(gm.getGoal(highId).status).toBe(GoalStatus.ACTIVE);

    gm.completeGoal(highId);
    expect(gm.getGoal(highId).status).toBe(GoalStatus.COMPLETED);
    expect(gm.getTopGoal().id).toBe(lowId);
  });

  test('reprioritizes goals dynamically', () => {
    const bus = createEventBus();
    const gm = createGoalManager(bus);

    const a = gm.addGoal({ name: 'a', priority: 0.2 });
    const b = gm.addGoal({ name: 'b', priority: 0.8 });
    expect(gm.getTopGoal().id).toBe(b);

    gm.reprioritize(a, 0.95);
    expect(gm.getTopGoal().id).toBe(a);
  });
});

describe('TaskQueue', () => {
  test('supports FIFO and priority enqueue', () => {
    const q = createTaskQueue();
    q.enqueue({ id: '1', name: 'first' });
    q.enqueue({ id: '2', name: 'second' });
    q.enqueue({ id: '0', name: 'urgent' }, true);

    expect(q.dequeue().id).toBe('0');
    expect(q.hasTask('0')).toBe(true);
    q.completeCurrent();
    expect(q.dequeue().id).toBe('1');
  });

  test('retries failed task until maxAttempts is reached', () => {
    const q = createTaskQueue();
    q.enqueue({ id: 't1', name: 'mine', maxAttempts: 2 });

    q.dequeue();
    q.failCurrent('blocked');
    // Re-queued for attempt 2
    expect(q.peek()?.id).toBe('t1');

    q.dequeue();
    q.failCurrent('still blocked');
    // Permanently failed
    expect(q.peek()).toBeNull();
  });
});
