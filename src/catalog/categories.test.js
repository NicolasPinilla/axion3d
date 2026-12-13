import { describe, expect, it } from 'vitest';
import { categoryOf, groupSlots, slotLabel } from './categories.js';

describe('categoryOf', () => {
  it('puts known mount points in their tab', () => {
    expect(categoryOf('f_bumper')).toBe('front');
    expect(categoryOf('mirror')).toBe('mirrors');
    expect(categoryOf('f_mirror')).toBe('mirrors');
    expect(categoryOf('sideskirt')).toBe('sides');
    expect(categoryOf('s_deflector')).toBe('sides');
    expect(categoryOf('r_deflector')).toBe('roof');
    expect(categoryOf('exhaust_l')).toBe('rear');
  });

  it('sends unknown mount points to "other"', () => {
    expect(categoryOf('toydash')).toBe('other');
  });
});

describe('slotLabel', () => {
  it('translates known names and keeps readable fallbacks', () => {
    expect(slotLabel('f_bumper')).toBe('Parachoques delantero');
    expect(slotLabel('toy_dash')).toBe('toy dash');
  });
});

describe('groupSlots', () => {
  it('keeps only non-empty tabs in tab order', () => {
    const groups = groupSlots(['sideskirt', 'f_bumper', 'f_grill']);
    expect(groups.map((g) => g.category.id)).toEqual(['front', 'sides']);
    expect(groups[0].slots).toEqual(['f_bumper', 'f_grill']);
  });
});
