import * as fs from 'fs';
import * as path from 'path';
import { CharacterError } from '../../server/character/character';
import {
  AddStatusToCharacter,
  GetCharacterRepByDocId,
  GetLevelUpOptions,
  OnLongRest,
  OnUseAction
} from '../../server/character/character_manipulation';
import { renderSpellSlots } from '../../client/ts/spells/spell_slots';
import { createCastMenu } from '../../client/ts/spells/spell_popup';
import { ResolveSpellDurationText, ResolveSpellRange, ResolveSpellRangeText } from '../../server/character/spells';

describe('Nerixina ("Saura") — Gray Elf Wizard 5 / Master Specialist 3 / Mage of the Arcane Order 5', () => {
  const SHEETS_DIR = path.join(__dirname, 'test_character_sheets');
  const NERIXINA_SOURCE = path.join(SHEETS_DIR, 'nerixina_test.txt');
  const TEMP_DIR = path.join(SHEETS_DIR, 'temp');
  let tempSheetPath: string;

  beforeEach(() => {
    if (!fs.existsSync(TEMP_DIR)) {
      fs.mkdirSync(TEMP_DIR, { recursive: true });
    }
    tempSheetPath = path.join(TEMP_DIR, `temp_nerixina_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.txt`);
    fs.copyFileSync(NERIXINA_SOURCE, tempSheetPath);
  });

  afterEach(() => {
    if (fs.existsSync(tempSheetPath)) {
      fs.unlinkSync(tempSheetPath);
    }
  });

  test('1. Parses Nerixina with zero errors/warnings and exact D&D 3.5e stats (BAB, Saves, Init, AC, Abilities, Skills, Advancement)', () => {
    const rep = GetCharacterRepByDocId(tempSheetPath);
    expect(rep instanceof CharacterError).toBe(false);
    if (rep instanceof CharacterError) return;

    expect(rep.parseSuccess).toBe(true);
    expect(rep.parseErrors).toEqual([]);
    expect(rep.parseWarnings).toEqual([]);
    expect(rep.name).toBe('Nerixina Amalahr, a.k.a. Saura');
    expect(rep.race).toBe('Elf');
    expect(rep.classes).toEqual([
      { name: 'Wizard', level: 5 },
      { name: 'Master Specialist', level: 3 },
      { name: 'Mage of the Arcane Order', level: 5 }
    ]);

    // Abilities: Dex 18 + 2 Gloves = 20 (+5), Int 24 + 4 Headband = 28 (+9)
    expect(rep.abilities.Str.currentScore).toBe(10);
    expect(rep.abilities.Dex.score).toBe(18);
    expect(rep.abilities.Dex.currentScore).toBe(20);
    expect(rep.abilities.Con.currentScore).toBe(15);
    expect(rep.abilities.Int.score).toBe(24);
    expect(rep.abilities.Int.currentScore).toBe(28);
    expect(rep.abilities.Wis.currentScore).toBe(16);
    expect(rep.abilities.Cha.currentScore).toBe(12);

    // HP, Init (+5 Dex + 4 Improved Initiative = +9), Speed (30 ft.)
    expect(rep.hp).toEqual({ current: 66, max: 66 });
    expect(rep.initBonus.bonus).toBe(9);
    expect(rep.speed.currentScore).toBe(30);

    // Saves (Robe of Greater Resistance +2 overrides Cloak +1; Passionate +1 Fort / -1 Will):
    // Fort: 3 base + 2 Con + 2 Res + 1 Passionate = +8
    // Ref:  3 base + 5 Dex + 2 Res = +10
    // Will: 11 base + 3 Wis + 2 Res - 1 Passionate = +15
    expect(rep.saves.Fort.bonus).toBe(8);
    expect(rep.saves.Ref.bonus).toBe(10);
    expect(rep.saves.Will.bonus).toBe(15);

    // AC (by the book): 10 + 5 Dex + 2 Amulet of Natural Armor + 1 Ring of Protection = 18
    expect(rep.ac.bonus).toBe(18);
    expect(rep.ac.touch.bonus).toBe(16);
    expect(rep.ac.flatFooted.bonus).toBe(13);

    // Skills: Spellcraft = 16 ranks + 9 Int + 3 Skill Focus + 2 Synergy (Knowledge Arcana) = +30
    expect(rep.skills['Spellcraft'].bonus).toBe(30);
    expect(rep.skills['Concentration'].bonus).toBe(18);
    expect(rep.skills['Knowledge (Arcana)'].bonus).toBe(25);
    expect(rep.skills['Listen'].bonus).toBe(5); // +3 Wis + 2 Elf
    expect(rep.skills['Spot'].bonus).toBe(5);

    // Sheet Settings & Advancement
    expect(rep.partyName).toBe('TeamD20_T&E');
    expect(rep.rolzRoomId).toBe('1jgtoswkc0');
    expect(rep.advancement?.xp).toBe(86950);
    expect(rep.advancement?.nextLevelXp).toBe(91000);

    // Level-Up Options recognize all 3 classes
    const opts = GetLevelUpOptions(tempSheetPath);
    expect(opts instanceof CharacterError).toBe(false);
    if (!(opts instanceof CharacterError)) {
      expect(opts.currentClasses.map(c => c.name)).toEqual([
        'Wizard',
        'Master Specialist',
        'Mage of the Arcane Order'
      ]);
    }
  });

  test('2. Computes exact weapons & touch attacks (Elvencraft Longbow +13 / 1d8+1, Ranged Touch +10, Noncombatant Dagger +3, Point Blank Shot)', () => {
    const rep = GetCharacterRepByDocId(tempSheetPath);
    expect(rep instanceof CharacterError).toBe(false);
    if (rep instanceof CharacterError) return;

    // Ranged Touch: +5 BAB + 5 Dex = +10; Melee Touch: +5 BAB + 0 Str - 2 Noncombatant = +3
    expect(rep.rangedTouchAttack.bonus).toBe(10);
    expect(rep.meleeTouchAttack.bonus).toBe(3);

    // Masterwork Composite Elvencraft Longbow + Bracers of Archery Greater: +13 Atk, 1d8 + 1 Dmg
    const bow = rep.weapons.find((w: any) => w.name.includes('Elvencraft Longbow'));
    expect(bow).toBeDefined();
    expect(bow.attackBonus.bonus).toBe(13);
    expect(bow.dmgValue).toBe('1d8 + 1');
    expect(bow.critValue).toBe('X3');

    // Dagger: +5 BAB + 0 Str - 2 Noncombatant = +3
    const dagger = rep.weapons.find((w: any) => w.name === 'Dagger');
    expect(dagger).toBeDefined();
    expect(dagger.attackBonus.bonus).toBe(3);

    // Point Blank Shot (< 30 ft.) adds +1 to ranged attack & damage (+14 / 1d8 + 2, Ranged Touch +11)
    const afterPbs = OnUseAction(tempSheetPath, 'Point Blank Shot (< 30 ft.)');
    expect(afterPbs instanceof CharacterError).toBe(false);
    if (afterPbs instanceof CharacterError) return;
    expect(afterPbs.rangedTouchAttack.bonus).toBe(11);
    const pbsBow = afterPbs.weapons.find((w: any) => w.name.includes('Elvencraft Longbow'));
    expect(pbsBow.attackBonus.bonus).toBe(14);
    expect(pbsBow.dmgValue).toBe('1d8 + 2');
  });

  test('3. Computes CL 13 Focused Specialist (Conjuration) slots, Save DCs, Metamagic, Active Buffs, and Tracked Actions + Long Rest', () => {
    const rep = GetCharacterRepByDocId(tempSheetPath);
    expect(rep instanceof CharacterError).toBe(false);
    if (rep instanceof CharacterError) return;

    const wizardData = rep.spellCasting.classSpellCastingData.find((c: any) => c.className === 'Wizard');
    expect(wizardData).toBeDefined();
    expect(wizardData.level).toBe(13);
    expect(wizardData.subtitle).toBe('Focused Specialist: Conjuration');
    expect(wizardData.facets?.specialistSchool).toBe('Conjuration');
    expect(wizardData.facets?.bannedSchools).toEqual(['Enchantment', 'Evocation', 'Necromancy']);

    // Focused Specialist slots (Int 28 / +9): [3,6,5,5,5,4,2,1] general + [3,3,3,3,3,3,3,3] conjuration
    expect(wizardData.spellSlots.slice(0, 8)).toEqual([3, 6, 5, 5, 5, 4, 2, 1]);
    expect(wizardData.bonusSlots?.conjuration?.slice(0, 8)).toEqual([3, 3, 3, 3, 3, 3, 3, 3]);

    // Every prepared spell in all 16 level/specialist buckets is valid
    for (const [lvlKey, slots] of Object.entries(wizardData.preparedSpells)) {
      for (const slot of slots as any[]) {
        expect({ lvlKey, spell: slot.spell, isValid: slot.isValid }).toEqual(
          expect.objectContaining({ isValid: true })
        );
      }
    }

    // Save DCs:
    // Conjuration (Grease, Lv 1): 10 + 1 + 9 Int + 1 SF + 1 GSF = 22
    expect(wizardData.preparedSpells['1 - conjuration'][0].saveDc).toBe(22);
    // Conjuration (Stun Ray, Lv 7): 10 + 7 + 9 Int + 1 SF + 1 GSF = 28
    expect(wizardData.preparedSpells['7 - conjuration'][0].saveDc).toBe(28);
    // Transmutation (Slow, Lv 3): 10 + 3 + 9 Int + 1 SF = 23
    const slowSlot = wizardData.preparedSpells['3'].find((s: any) => s.spell === 'Slow');
    expect(slowSlot?.saveDc).toBe(23);

    // Metamagic feats
    const metaTags = rep.spellCasting.availableMetamagic.map((m: any) => m.tag);
    expect(metaTags).toEqual(expect.arrayContaining(['Cooperative', 'Extended', 'Sculpted']));

    // Active buffs: Mage Armor, Greater (+6 Armor AC -> 24) & Nerveskitter (+5 Init -> 14)
    const afterArmor = AddStatusToCharacter(tempSheetPath, 'Mage Armor, Greater', 780);
    expect(afterArmor instanceof CharacterError).toBe(false);
    if (afterArmor instanceof CharacterError) return;
    expect(afterArmor.ac.bonus).toBe(24);

    const afterNerve = AddStatusToCharacter(tempSheetPath, 'Nerveskitter', 1);
    expect(afterNerve instanceof CharacterError).toBe(false);
    if (afterNerve instanceof CharacterError) return;
    expect(afterNerve.initBonus.bonus).toBe(14);

    // Tracked actions: Abrupt Jaunt (9/day), Boots of Long Stepping (3/day), Metamagic School Focus (3/day), Pearl of Power (1/day)
    expect(afterNerve.actionsMetadata['Abrupt Jaunt'].maxUses).toBe(9);
    expect(afterNerve.actionsMetadata['Boots of Long Stepping'].maxUses).toBe(3);
    expect(afterNerve.actionsMetadata['Metamagic School Focus'].maxUses).toBe(3);
    expect(afterNerve.actionsMetadata['Pearl of Power'].maxUses).toBe(1);

    const afterJaunt = OnUseAction(tempSheetPath, 'Abrupt Jaunt');
    expect(afterJaunt instanceof CharacterError).toBe(false);
    if (afterJaunt instanceof CharacterError) return;
    expect(afterJaunt.actionsMetadata['Abrupt Jaunt'].usesRemaining).toBe(8);

    const afterRest = OnLongRest(tempSheetPath);
    expect(afterRest instanceof CharacterError).toBe(false);
    if (afterRest instanceof CharacterError) return;
    expect(afterRest.ac.bonus).toBe(18);
    expect(afterRest.initBonus.bonus).toBe(9);
    expect(afterRest.actionsMetadata['Abrupt Jaunt'].usesRemaining).toBe(9);
  });

  test('4. Client renderSpellSlots renders Focused Specialist Conjuration bonus slots alongside general slots on Levels 0-7', () => {
    const rep = GetCharacterRepByDocId(tempSheetPath);
    expect(rep instanceof CharacterError).toBe(false);
    if (rep instanceof CharacterError) return;

    const wizardData = rep.spellCasting.classSpellCastingData.find((c: any) => c.className === 'Wizard');
    expect(wizardData.spellSlotBreakdowns[0]).toBe(
      'Level 0: 3 general (4 base (Wizard 13) -1 (Focused Specialist)) + 3 conjuration (Focused Specialist) = 6 total'
    );
    expect(wizardData.spellSlotBreakdowns[4]).toBe(
      'Level 4: 5 general (4 base (Wizard 13) +2 (Int 28) -1 (Focused Specialist)) + 3 conjuration (Focused Specialist) = 8 total'
    );

    const htmlTabs = renderSpellSlots(
      wizardData.spellSlots,
      wizardData.preparedSpells,
      'Wizard',
      wizardData.preparation,
      wizardData.knownSpells,
      'tabs',
      new Set(),
      wizardData.bonusSlots,
      wizardData.spellSlotBreakdowns
    );

    // Tabs reflect combined general + 3 conjuration specialist slots: Lv0 3+3=6, Lv1 6+3=9, Lv7 1+3=4
    expect(htmlTabs).toContain('Level 0 (6/6)');
    expect(htmlTabs).toContain('Level 1 (9/9)');
    expect(htmlTabs).toContain('Level 7 (4/4)');
    expect(htmlTabs).toContain('data-slot-breakdown-tooltip="Level 4: 5 general (4 base (Wizard 13) +2 (Int 28) -1 (Focused Specialist)) + 3 conjuration (Focused Specialist) = 8 total"');
    expect(htmlTabs).toContain('data-pool="conjuration"');
    expect(htmlTabs).toContain('Grease');
    expect(htmlTabs).not.toContain('Discrepancy!');

    const htmlList = renderSpellSlots(
      wizardData.spellSlots,
      wizardData.preparedSpells,
      'Wizard',
      wizardData.preparation,
      wizardData.knownSpells,
      'list',
      new Set(),
      wizardData.bonusSlots,
      wizardData.spellSlotBreakdowns
    );
    expect(htmlList).toContain('Level 0 Spells (3 slots + 3 conjuration)');
    expect(htmlList).toContain('Level 1 Spells (6 slots + 3 conjuration)');
    expect(htmlList).toContain('data-slot-breakdown-tooltip="Level 0: 3 general (4 base (Wizard 13) -1 (Focused Specialist)) + 3 conjuration (Focused Specialist) = 6 total"');
  });

  test('5. Spell Popup metadata resolves exact Range (ft.), Duration, SR, Area/Target scaling, and maxTargets (Haste, Dimension Step, Grease, Enlarge/Extend)', () => {
    // Pure range & duration resolution with Enlarge / Extend metamagic
    expect(ResolveSpellRange('Close', 13)).toEqual({ feet: 55, text: 'Close (55 ft.)' });
    expect(ResolveSpellRange('Medium', 13)).toEqual({ feet: 230, text: 'Medium (230 ft.)' });
    expect(ResolveSpellRange('Long', 13)).toEqual({ feet: 920, text: 'Long (920 ft.)' });
    expect(ResolveSpellRange('Medium', 13, ['Enlarged'])).toEqual({ feet: 460, text: 'Medium (460 ft., Enlarged)' });
    expect(ResolveSpellRange('Personal', 13)).toEqual({ feet: 0, text: 'Personal' });
    expect(ResolveSpellRange('30 ft.', 13)).toEqual({ feet: 30, text: '30 ft.' });
    expect(ResolveSpellRange('Touch', 13)).toEqual({ feet: null, text: 'Touch' });
    expect(ResolveSpellRangeText('Medium', 13)).toBe('Medium (230 ft.)');
    expect(ResolveSpellDurationText('Haste', 13)).toBe('13 rounds');
    expect(ResolveSpellDurationText('Haste', 13, ['Extended'])).toBe('26 rounds (Extended)');

    const rep = GetCharacterRepByDocId(tempSheetPath);
    expect(rep instanceof CharacterError).toBe(false);
    if (rep instanceof CharacterError) return;

    const wizardData = rep.spellCasting.classSpellCastingData.find((c: any) => c.className === 'Wizard');
    const hasteSlot = wizardData.preparedSpells['3'].find((s: any) => s.spell === 'Haste');
    expect(hasteSlot).toMatchObject({
      rangeFeet: 55,
      rangeText: 'Close (55 ft.)',
      targetText: 'Up to 13 creatures (no two > 30 ft. apart)',
      maxTargets: 13,
      durationText: '13 rounds',
      sr: true
    });

    const dimStepSlot = wizardData.preparedSpells['3 - conjuration'].find((s: any) => s.spell === 'Dimension Step');
    expect(dimStepSlot).toMatchObject({
      rangeText: 'Close (55 ft.)',
      targetText: 'Up to 4 willing creatures',
      maxTargets: 4,
      durationText: 'Instantaneous'
    });

    const greaseSlot = wizardData.preparedSpells['1 - conjuration'][0];
    expect(greaseSlot).toMatchObject({
      rangeText: 'Close (55 ft.)',
      targetText: '10-ft. square or one object',
      durationText: '13 rounds',
      saveDc: 22,
      sr: false
    });

    // Cast popup renders resolved range, target, duration, Save DC, SR, and maxTargets header
    const hasteHtml = createCastMenu({ ...hasteSlot, level: 3, slot: 1, casterClass: 'Wizard' });
    expect(hasteHtml).toContain('<strong>Range:</strong> Close (55 ft.)');
    expect(hasteHtml).toContain('<strong>Target:</strong> Up to 13 creatures (no two &gt; 30 ft. apart)'.replace('&gt;', '>'));
    expect(hasteHtml).toContain('<strong>Duration:</strong> 13 rounds');
    expect(hasteHtml).toContain('<strong>SR:</strong> Yes');
    expect(hasteHtml).toContain('Targets (up to 13):');

    const greaseHtml = createCastMenu({ ...greaseSlot, level: 1, slot: 0, casterClass: 'Wizard' });
    expect(greaseHtml).toContain('<strong>Target:</strong> 10-ft. square or one object');
    expect(greaseHtml).toContain('<strong>Save DC:</strong>');
    expect(greaseHtml).toContain('22 (Reflex negates)');
    expect(greaseHtml).toContain('<strong>SR:</strong> No');
  });
});
