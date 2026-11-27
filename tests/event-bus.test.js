import { describe, test, expect } from 'bun:test';
import { createEventBus, Priority, EventCategory } from '../core/event-bus.js';

describe('EventBus', () => {
  test('executes handlers in priority order', () => {
    const bus = createEventBus();
    const order = [];

    bus.on('test:order', () => order.push('low'), Priority.LOW);
    bus.on('test:order', () => order.push('critical'), Priority.CRITICAL);
    bus.on('test:order', () => order.push('normal'), Priority.NORMAL);
    bus.on('test:order', () => order.push('high'), Priority.HIGH);

    bus.emit('test:order', {});
    expect(order).toEqual(['critical', 'high', 'normal', 'low']);
  });

  test('supports once and unsubscribe', () => {
    const bus = createEventBus();
    let onceCount = 0;
    let onCount = 0;

    bus.once('ping', () => { onceCount++; });
    const unsub = bus.on('ping', () => { onCount++; });

    bus.emit('ping');
    unsub();
    bus.emit('ping');

    expect(onceCount).toBe(1);
    expect(onCount).toBe(1);
  });

  test('isolates handler errors and notifies category listeners', () => {
    const bus = createEventBus();
    const seen = [];

    bus.on('boom', () => { throw new Error('handler failure'); }, Priority.HIGH);
    bus.on('boom', (ev) => seen.push(`direct:${ev.data.v}`), Priority.NORMAL);
    bus.onCategory(EventCategory.AGENT, (ev) => seen.push(`cat:${ev.name}`));

    bus.emit('boom', { v: 42 }, EventCategory.AGENT);
    expect(seen).toEqual(['direct:42', 'cat:boom']);
  });

  test('records and filters event history', () => {
    const bus = createEventBus();
    bus.emit('a', { n: 1 }, EventCategory.WORLD);
    bus.emit('b', { n: 2 }, EventCategory.CHAT);
    bus.emit('a', { n: 3 }, EventCategory.WORLD);

    expect(bus.getHistory({ name: 'a' })).toHaveLength(2);
    expect(bus.getHistory({ category: EventCategory.CHAT })).toHaveLength(1);
  });
});
