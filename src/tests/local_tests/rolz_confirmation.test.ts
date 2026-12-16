import {
  buildBatchedRolzMessage,
  buildConfirmationRollMessage,
  evaluateAttackConfirmation,
  extractDiceExpression,
  extractNaturalD20,
  parseCritMinFromCritString
} from '../../client/ts/character/rolz_confirm';

describe('Rolz Attack Confirmation Rerolls (Crit Threat Range & Nat 1)', () => {
  test('parseCritMinFromCritString extracts weapon threat range minimum accurately', () => {
    expect(parseCritMinFromCritString('X2')).toBe(20);
    expect(parseCritMinFromCritString('X3')).toBe(20);
    expect(parseCritMinFromCritString('19-20X2')).toBe(19);
    expect(parseCritMinFromCritString('18-20/x2')).toBe(18);
    expect(parseCritMinFromCritString('17-20X2')).toBe(17);
    expect(parseCritMinFromCritString('15-20X2')).toBe(15);
    expect(parseCritMinFromCritString(undefined)).toBe(20);
  });

  test('extractNaturalD20 reads natural d20 from Rolz details and ignores damage rolls', () => {
    expect(extractNaturalD20({ input: 'd20+15', result: 35, details: '(20 +15)' })).toBe(20);
    expect(extractNaturalD20({ input: 'd20+15', result: 16, details: '(1 +15)' })).toBe(1);
    expect(extractNaturalD20({ input: 'd20-2', result: 17, details: '(19 -2)' })).toBe(19);
    expect(extractNaturalD20({ input: '1d20+8', result: 26, details: '' })).toBe(18); // arithmetic fallback
    expect(extractNaturalD20({ input: 'd20', result: 20, details: '' })).toBe(20);
    // Damage rolls must return null
    expect(extractNaturalD20({ input: '1d8+6', result: 14, details: '(8 +6)' })).toBeNull();
    expect(extractNaturalD20({ input: '2d6+4', result: 11, details: '(5 +2 +4)' })).toBeNull();
  });

  test('evaluateAttackConfirmation triggers crit on threat range and fumble on nat 1', () => {
    // Standard x3 weapon (critMin 20)
    expect(evaluateAttackConfirmation(20, 20)).toBe('crit');
    expect(evaluateAttackConfirmation(19, 20)).toBeNull();
    expect(evaluateAttackConfirmation(1, 20)).toBe('fumble');
    expect(evaluateAttackConfirmation(12, 20)).toBeNull();

    // Longsword (19-20)
    expect(evaluateAttackConfirmation(19, 19)).toBe('crit');
    expect(evaluateAttackConfirmation(20, 19)).toBe('crit');
    expect(evaluateAttackConfirmation(18, 19)).toBeNull();
    expect(evaluateAttackConfirmation(1, 19)).toBe('fumble');

    // Keen Scimitar / Improved Critical Rapier (15-20)
    expect(evaluateAttackConfirmation(15, 15)).toBe('crit');
    expect(evaluateAttackConfirmation(14, 15)).toBeNull();
    expect(evaluateAttackConfirmation(1, 15)).toBe('fumble');
  });

  test('buildConfirmationRollMessage preserves d20 bonus and formats Crit/Fumble Confirm Rolz string', () => {
    expect(buildConfirmationRollMessage('#d20+15 #Waraxe Attack', 'crit'))
      .toBe('#d20+15 #Crit Confirm - Waraxe Attack');
    expect(buildConfirmationRollMessage('#d20+15 #Waraxe Attack', 'fumble'))
      .toBe('#d20+15 #Fumble Confirm - Waraxe Attack');
    expect(buildConfirmationRollMessage('#d20+7 #Melee Touch', 'crit'))
      .toBe('#d20+7 #Crit Confirm - Melee Touch');
    expect(buildConfirmationRollMessage('#d20-1', 'fumble'))
      .toBe('#d20-1 #Fumble Confirm');
  });

  test('buildBatchedRolzMessage combines multiple attacks or confirmations into a single Rolz POST', () => {
    expect(extractDiceExpression('#d20+11 #Unarmed Attack')).toBe('d20+11');
    expect(extractDiceExpression('#d20-2')).toBe('d20-2');

    const batched = buildBatchedRolzMessage([
      { label: 'Unarmed (#1)', rollMessage: '#d20+11 #Unarmed Attack' },
      { label: 'Unarmed (#2)', rollMessage: '#d20+11 #Unarmed Flurry Attack' },
      { label: 'Unarmed (#3)', rollMessage: '#d20+6 #Unarmed Attack (2nd)' }
    ]);
    expect(batched).toBe('Unarmed (#1): [d20+11] | Unarmed (#2): [d20+11] | Unarmed (#3): [d20+6]');
    expect(batched.startsWith('#')).toBe(false);
  });
});
