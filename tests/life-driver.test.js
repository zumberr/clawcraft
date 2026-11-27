import { describe, test, expect } from 'bun:test';
import { createEventBus, EventCategory } from '../core/event-bus.js';
import { createGoalManager, GoalSource } from '../planning/goal-manager.js';
import { createLifeDriver } from '../soul/life-driver.js';

describe('LifeDriver', () => {
  function setup({ activeBehavior = null } = {}) {
    const bus = createEventBus();
    const goalManager = createGoalManager(bus);
    const satisfied = [];
    const behaviorManager = { getActive: () => activeBehavior };
    const motivations = { satisfy: (need, amount) => satisfied.push({ need, amount }) };
    const schedule = {};

    const lifeDriver = createLifeDriver(bus, goalManager, behaviorManager, motivations, schedule);
    lifeDriver.initialize();

    return { bus, goalManager, lifeDriver, satisfied };
  }

  test('creates an autonomous goal from motivation:urge and deduplicates', () => {
    const { bus, goalManager } = setup();

    bus.emit('motivation:urge', { need: 'exploration', level: 0.8 }, EventCategory.SOUL);
    bus.emit('motivation:urge', { need: 'exploration', level: 0.9 }, EventCategory.SOUL);

    const goals = goalManager.getPendingGoals();
    expect(goals).toHaveLength(1);
    expect(goals[0].name).toBe('explore_area');
    expect(goals[0].source).toBe(GoalSource.AUTONOMOUS);
  });

  test('does not override an active player-requested behavior', () => {
    const { bus, goalManager } = setup({ activeBehavior: { requester: 'Steve' } });

    bus.emit('motivation:urge', { need: 'security', level: 0.9 }, EventCategory.SOUL);
    expect(goalManager.getPendingGoals()).toHaveLength(0);
  });

  test('satisfies motivation drive when corresponding goal completes', () => {
    const { bus, goalManager, satisfied } = setup();

    bus.emit('motivation:urge', { need: 'security', level: 0.8 }, EventCategory.SOUL);
    const goal = goalManager.getPendingGoals()[0];
    goalManager.completeGoal(goal.id);

    expect(satisfied).toEqual([{ need: 'security', amount: 0.3 }]);
  });
});
