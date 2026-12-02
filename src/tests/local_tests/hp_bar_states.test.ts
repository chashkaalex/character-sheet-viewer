import { getHealthStateInfo, updateHpMeter } from '../../client/ts/dashboard/hp';

function createMockMeter(): any {
  const classSet = new Set<string>();
  return {
    min: 0,
    max: 0,
    value: 0,
    low: 0,
    high: 0,
    optimum: 0,
    style: {},
    dataset: {},
    removeAttribute: () => {},
    addEventListener: () => {},
    classList: {
      add: (...cls: string[]) => cls.forEach(c => classSet.add(c)),
      remove: (...cls: string[]) => cls.forEach(c => classSet.delete(c)),
      contains: (c: string) => classSet.has(c)
    }
  };
}

describe('Health Bar Color States & D&D 3.5e PHB Tooltips', () => {
  test('classifies healthy, wounded, critical, disabled, dying, and dead states per PHB p. 145', () => {
    expect(getHealthStateInfo(80, 100).state).toBe('healthy');
    expect(getHealthStateInfo(50, 100).state).toBe('wounded');
    expect(getHealthStateInfo(25, 100).state).toBe('critical');

    const disabled = getHealthStateInfo(0, 100);
    expect(disabled.state).toBe('disabled');
    expect(disabled.tooltip).toContain('Disabled');
    expect(disabled.tooltip).toContain('PHB p. 145');

    const dying = getHealthStateInfo(-5, 100);
    expect(dying.state).toBe('dying');
    expect(dying.tooltip).toContain('Dying');
    expect(dying.tooltip).toContain('stabilized');

    const dead = getHealthStateInfo(-10, 100);
    expect(dead.state).toBe('dead');
    expect(dead.tooltip).toContain('Dead');
  });

  test('classifies nonlethal staggered and unconscious states per PHB p. 146', () => {
    const staggered = getHealthStateInfo(20, 100, 20);
    expect(staggered.state).toBe('staggered');
    expect(staggered.tooltip).toContain('Staggered');
    expect(staggered.tooltip).toContain('PHB p. 146');

    const unconscious = getHealthStateInfo(20, 100, 25);
    expect(unconscious.state).toBe('unconscious');
    expect(unconscious.tooltip).toContain('Unconscious');
    expect(unconscious.tooltip).toContain('helpless');
  });

  test('updateHpMeter sets thresholds, updates hp-state-* class, and attaches tooltip', () => {
    const meter = createMockMeter();

    updateHpMeter(meter, 90, 100);
    expect(meter.max).toBe(100);
    expect(meter.value).toBe(90);
    expect(meter.high).toBe(50);
    expect(meter.low).toBe(25);
    expect(meter.classList.contains('hp-state-healthy')).toBe(true);
    expect(meter.dataset.tooltip).toContain('Healthy');

    updateHpMeter(meter, 40, 100);
    expect(meter.classList.contains('hp-state-healthy')).toBe(false);
    expect(meter.classList.contains('hp-state-wounded')).toBe(true);

    updateHpMeter(meter, -3, 100);
    expect(meter.value).toBe(0);
    expect(meter.classList.contains('hp-state-dying')).toBe(true);
    expect(meter.dataset.tooltip).toContain('Dying');
  });
});
