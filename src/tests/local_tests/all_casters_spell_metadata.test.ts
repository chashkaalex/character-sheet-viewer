import * as path from 'path';
import { CharacterError } from '../../server/character/character';
import { GetCharacterRepByDocId } from '../../server/character/character_manipulation';
import { createCastMenu } from '../../client/ts/spells/spell_popup';
import { renderSpellSlots } from '../../client/ts/spells/spell_slots';

const SHEETS_DIR = path.join(__dirname, 'test_character_sheets');

describe('All Party Casters — Exact Spell Metadata, Slot Breakdowns, Range (ft.), Duration, SR & Save DCs', () => {
  test('1. Bess (Bard 13): exact slot breakdowns, CL 13 rangeFeet/rangeText, durationText, targetText, maxTargets, and Save DCs', () => {
    const rep = GetCharacterRepByDocId(path.join(SHEETS_DIR, 'bess_test.txt'));
    expect(rep instanceof CharacterError).toBe(false);
    if (rep instanceof CharacterError) return;

    const bard = rep.spellCasting.classSpellCastingData.find((c: any) => c.className === 'Bard');
    expect(bard).toBeDefined();
    expect(bard.level).toBe(13);
    expect(bard.subtitle).toBeUndefined();
    expect(bard.spellSlotBreakdowns.slice(0, 6)).toEqual([
      'Level 0: 3 slots (3 base (Bard 13))',
      'Level 1: 5 slots (3 base (Bard 13) +2 (Cha 24))',
      'Level 2: 5 slots (3 base (Bard 13) +2 (Cha 24))',
      'Level 3: 5 slots (3 base (Bard 13) +2 (Cha 24))',
      'Level 4: 3 slots (2 base (Bard 13) +1 (Cha 24))',
      'Level 5: 1 slot (0 base (Bard 13) +1 (Cha 24))'
    ]);

    const grease = bard.knownSpells['1'].find((s: any) => s.spellName === 'Grease');
    expect(grease).toMatchObject({
      casterLevel: 13,
      range: 'Close',
      rangeFeet: 55,
      rangeText: 'Close (55 ft.)',
      durationText: '13 rounds',
      targetText: '10-ft. square or one object',
      saveDc: 18,
      saveDcString: 'DC 18 (Reflex negates): 10 base +1 spell level +7 Cha modifier',
      sr: false
    });

    const glitterdust = bard.knownSpells['2'].find((s: any) => s.spellName === 'Glitterdust');
    expect(glitterdust).toMatchObject({
      casterLevel: 13,
      range: 'Medium',
      rangeFeet: 230,
      rangeText: 'Medium (230 ft.)',
      durationText: '13 rounds',
      targetText: '10-ft. radius spread',
      saveDc: 19,
      saveDcString: 'DC 19 (Will negates (blinding only)): 10 base +2 spell level +7 Cha modifier',
      sr: false
    });

    const haste = bard.knownSpells['3'].find((s: any) => s.spellName === 'Haste');
    expect(haste).toMatchObject({
      casterLevel: 13,
      range: 'Close',
      rangeFeet: 55,
      rangeText: 'Close (55 ft.)',
      durationText: '13 rounds',
      targetText: 'Up to 13 creatures (no two > 30 ft. apart)',
      maxTargets: 13,
      saveDc: null,
      sr: true
    });
  });

  test('2. Thror (Monk 6 / Cleric 3 / Sacred Fist 3, CL 10): exact Domain slot breakdowns, fixed/touch ranges, and CL 10 durations', () => {
    const rep = GetCharacterRepByDocId(path.join(SHEETS_DIR, 'thror_test.txt'));
    expect(rep instanceof CharacterError).toBe(false);
    if (rep instanceof CharacterError) return;

    const cleric = rep.spellCasting.classSpellCastingData.find((c: any) => c.className === 'Cleric');
    expect(cleric).toBeDefined();
    expect(cleric.level).toBe(10);
    expect(cleric.subtitle).toBe('Domains: Protection, Strength');
    expect(cleric.bonusSlots?.domain?.slice(0, 4)).toEqual([0, 1, 1, 1]);
    expect(cleric.spellSlotBreakdowns.slice(0, 4)).toEqual([
      'Level 0: 5 slots (5 base (Cleric 6))',
      'Level 1: 5 general (3 base (Cleric 6) +2 (Wis 22)) + 1 domain (Domain) = 6 total',
      'Level 2: 5 general (3 base (Cleric 6) +2 (Wis 22)) + 1 domain (Domain) = 6 total',
      'Level 3: 3 general (2 base (Cleric 6) +1 (Wis 22)) + 1 domain (Domain) = 4 total'
    ]);

    const detectMagic = cleric.preparedSpells['0'].find((s: any) => s.spell === 'Detect Magic');
    expect(detectMagic).toMatchObject({
      casterLevel: 10,
      range: '60 ft.',
      rangeFeet: 60,
      rangeText: '60 ft.',
      durationText: '10 min.',
      targetText: 'Area'
    });

    const light = cleric.preparedSpells['0'].find((s: any) => s.spell === 'Light');
    expect(light).toMatchObject({
      casterLevel: 10,
      range: 'Touch',
      rangeFeet: null,
      rangeText: 'Touch',
      durationText: '100 min.',
      targetText: 'Object'
    });

    const shieldOfFaith = cleric.knownSpells['1'].find((s: any) => s.spellName === 'Shield of Faith');
    expect(shieldOfFaith).toMatchObject({
      casterLevel: 10,
      range: 'Touch',
      rangeFeet: null,
      rangeText: 'Touch',
      durationText: '10 min.',
      targetText: 'One Creature'
    });

    const prayer = cleric.knownSpells['3'].find((s: any) => s.spellName === 'Prayer');
    expect(prayer).toMatchObject({
      casterLevel: 10,
      range: '40 ft.',
      rangeFeet: 40,
      rangeText: '40 ft.',
      durationText: '10 rounds',
      targetText: '40-ft. radius burst centered on you',
      sr: true
    });
  });

  test('3. Morty (Rogue 5 / Beguiler 1 / Unseen Seer 5, CL 10 with Divination Spell Power): school-adjusted CL, ranges, durations, and Save DCs', () => {
    const rep = GetCharacterRepByDocId(path.join(SHEETS_DIR, 'morty_test.txt'));
    expect(rep instanceof CharacterError).toBe(false);
    if (rep instanceof CharacterError) return;

    const beguiler = rep.spellCasting.classSpellCastingData.find((c: any) => c.className === 'Beguiler');
    expect(beguiler).toBeDefined();
    expect(beguiler.level).toBe(10);
    expect(beguiler.spellSlotBreakdowns.slice(0, 4)).toEqual([
      'Level 0: 6 slots (6 base (Beguiler 6))',
      'Level 1: 8 slots (6 base (Beguiler 6) +2 (Int 22))',
      'Level 2: 7 slots (5 base (Beguiler 6) +2 (Int 22))',
      'Level 3: 4 slots (3 base (Beguiler 6) +1 (Int 22))'
    ]);

    // Non-Divination schools suffer -1 CL from Divination Spell Power -> effective CL 9
    const glitterdust = beguiler.knownSpells['2'].find((s: any) => s.spellName === 'Glitterdust');
    expect(glitterdust).toMatchObject({
      casterLevel: 9,
      range: 'Medium',
      rangeFeet: 190,
      rangeText: 'Medium (190 ft.)',
      durationText: '9 rounds',
      targetText: '10-ft. radius spread',
      saveDc: 18,
      saveDcString: 'DC 18 (Will negates (blinding only)): 10 base +2 spell level +6 Int modifier',
      sr: false
    });

    const haste = beguiler.knownSpells['3'].find((s: any) => s.spellName === 'Haste');
    expect(haste).toMatchObject({
      casterLevel: 9,
      range: 'Close',
      rangeFeet: 45,
      rangeText: 'Close (45 ft.)',
      durationText: '9 rounds',
      targetText: 'Up to 9 creatures (no two > 30 ft. apart)',
      maxTargets: 9,
      sr: true
    });

    const slow = beguiler.knownSpells['3'].find((s: any) => s.spellName === 'Slow');
    expect(slow).toMatchObject({
      casterLevel: 9,
      range: 'Close',
      rangeFeet: 45,
      rangeText: 'Close (45 ft.)',
      durationText: '9 rounds',
      targetText: 'Up to 9 creatures (no two > 30 ft. apart)',
      maxTargets: 9,
      saveDc: 19,
      saveDcString: 'DC 19 (Will negates): 10 base +3 spell level +6 Int modifier',
      sr: true
    });
  });

  test('4. Nerixina (Wizard 5 / Master Specialist 3 / MotAO 5, CL 13 Focused Specialist): exact slot breakdowns, ranges, durations, Save DCs & popup HTML', () => {
    const rep = GetCharacterRepByDocId(path.join(SHEETS_DIR, 'nerixina_test.txt'));
    expect(rep instanceof CharacterError).toBe(false);
    if (rep instanceof CharacterError) return;

    const wizard = rep.spellCasting.classSpellCastingData.find((c: any) => c.className === 'Wizard');
    expect(wizard).toBeDefined();
    expect(wizard.level).toBe(13);
    expect(wizard.subtitle).toBe('Focused Specialist: Conjuration');
    expect(wizard.spellSlotBreakdowns.slice(0, 8)).toEqual([
      'Level 0: 3 general (4 base (Wizard 13) -1 (Focused Specialist)) + 3 conjuration (Focused Specialist) = 6 total',
      'Level 1: 6 general (4 base (Wizard 13) +3 (Int 28) -1 (Focused Specialist)) + 3 conjuration (Focused Specialist) = 9 total',
      'Level 2: 5 general (4 base (Wizard 13) +2 (Int 28) -1 (Focused Specialist)) + 3 conjuration (Focused Specialist) = 8 total',
      'Level 3: 5 general (4 base (Wizard 13) +2 (Int 28) -1 (Focused Specialist)) + 3 conjuration (Focused Specialist) = 8 total',
      'Level 4: 5 general (4 base (Wizard 13) +2 (Int 28) -1 (Focused Specialist)) + 3 conjuration (Focused Specialist) = 8 total',
      'Level 5: 4 general (3 base (Wizard 13) +2 (Int 28) -1 (Focused Specialist)) + 3 conjuration (Focused Specialist) = 7 total',
      'Level 6: 2 general (2 base (Wizard 13) +1 (Int 28) -1 (Focused Specialist)) + 3 conjuration (Focused Specialist) = 5 total',
      'Level 7: 1 general (1 base (Wizard 13) +1 (Int 28) -1 (Focused Specialist)) + 3 conjuration (Focused Specialist) = 4 total'
    ]);

    const grease = wizard.preparedSpells['1 - conjuration'][0];
    expect(grease).toMatchObject({
      spell: 'Grease',
      casterLevel: 13,
      rangeFeet: 55,
      rangeText: 'Close (55 ft.)',
      durationText: '13 rounds',
      targetText: '10-ft. square or one object',
      saveDc: 22,
      sr: false
    });

    const dimStep = wizard.preparedSpells['3 - conjuration'].find((s: any) => s.spell === 'Dimension Step');
    expect(dimStep).toMatchObject({
      casterLevel: 13,
      rangeFeet: 55,
      rangeText: 'Close (55 ft.)',
      durationText: 'Instantaneous',
      targetText: 'Up to 4 willing creatures',
      maxTargets: 4
    });

    const popupHtml = createCastMenu({ ...dimStep, level: 3, slot: 2, casterClass: 'Wizard', isDomain: true, poolKey: 'conjuration' });
    expect(popupHtml).toContain('<strong>School:</strong> Conjuration');
    expect(popupHtml).toContain('<strong>Level:</strong> 3 Conjuration');
    expect(popupHtml).not.toContain('3 Domain');
    expect(popupHtml).toContain('<strong>Range:</strong> Close (55 ft.)');
    expect(popupHtml).toContain('<strong>Target:</strong> Up to 4 willing creatures');
    expect(popupHtml).toContain('<strong>Duration:</strong> Instantaneous');
    expect(popupHtml).toContain('Targets (up to 4):');

    // Every prepared spell on Nerixina has full school, rangeText, targetText, and durationText
    for (const [lvlKey, slots] of Object.entries(wizard.preparedSpells)) {
      for (const s of slots as any[]) {
        expect({ lvlKey, spell: s.spell, hasMeta: Boolean(s.school && s.rangeText && s.targetText && s.durationText) }).toEqual(
          expect.objectContaining({ hasMeta: true })
        );
      }
    }

    const acidSplash = wizard.preparedSpells['0 - conjuration'][0];
    const acidHtml = createCastMenu({ ...acidSplash, level: 0, slot: 0, casterClass: 'Wizard', isDomain: true, poolKey: 'conjuration' });
    expect(acidHtml).toContain('<strong>School:</strong> Conjuration');
    expect(acidHtml).toContain('<strong>Level:</strong> 0 Conjuration');
    expect(acidHtml).toContain('<strong>Range:</strong> Close (55 ft.)');
    expect(acidHtml).toContain('<strong>Target:</strong> One orb of acid (ranged touch, 1d3 acid)');
    expect(acidHtml).toContain('<strong>Duration:</strong> Instantaneous');
    expect(acidHtml).toContain('<strong>SR:</strong> No');

    // Spell cards render data-school attributes for school color coding
    const slotsHtml = renderSpellSlots(
      wizard.spellSlots,
      wizard.preparedSpells,
      'Wizard',
      'Prepared',
      wizard.knownSpells,
      'tabs',
      new Set(),
      wizard.bonusSlots,
      wizard.spellSlotBreakdowns
    );
    expect(slotsHtml).toContain('data-school="conjuration"');
    expect(slotsHtml).toContain('data-pool-badge="C"');
    expect(slotsHtml).toContain('title="Acid Splash (Conjuration)"');
  });
});
