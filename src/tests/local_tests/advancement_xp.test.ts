import * as fs from 'fs';
import * as path from 'path';
import {
  formatXpLogLine,
  getAttainableLevelForXp,
  getXpForLevel,
  parseAdvancementSection
} from '../../server/character/properties/advancement';
import {
  GetCharacterRepByDocId,
  UpdateXp
} from '../../server/character/character_manipulation';
import { CharacterError } from '../../server/character/character';
import { renderAdvancementSection } from '../../client/ts/character/advancement_ui';

describe('Track 2 Step 1: Advancement Section, XP Log & UI', () => {
  const TEST_SHEETS_DIR = path.join(__dirname, 'test_character_sheets');
  const TEMP_DIR = path.join(TEST_SHEETS_DIR, 'temp');
  const TEMP_ADV_SHEET = path.join(TEMP_DIR, 'temp_advancement_bess.txt');

  beforeAll(() => {
    if (!fs.existsSync(TEMP_DIR)) {
      fs.mkdirSync(TEMP_DIR, { recursive: true });
    }
  });

  afterEach(() => {
    if (fs.existsSync(TEMP_ADV_SHEET)) {
      fs.unlinkSync(TEMP_ADV_SHEET);
    }
  });

  test('1. D&D 3.5 PHB Table 3-2 XP formula and attainable level calculation', () => {
    expect(getXpForLevel(1)).toBe(0);
    expect(getXpForLevel(2)).toBe(1000);
    expect(getXpForLevel(3)).toBe(3000);
    expect(getXpForLevel(4)).toBe(6000);
    expect(getXpForLevel(12)).toBe(66000);
    expect(getXpForLevel(13)).toBe(78000);
    expect(getXpForLevel(14)).toBe(91000);
    expect(getXpForLevel(20)).toBe(190000);
    expect(getXpForLevel(21)).toBe(210000);

    expect(getAttainableLevelForXp(0)).toBe(1);
    expect(getAttainableLevelForXp(999)).toBe(1);
    expect(getAttainableLevelForXp(1000)).toBe(2);
    expect(getAttainableLevelForXp(69115)).toBe(12);
    expect(getAttainableLevelForXp(78000)).toBe(13);
    expect(getAttainableLevelForXp(91000)).toBe(14);
  });

  test('2. parseAdvancementSection returns null when absent and parses XP, LA, XP log, Level Up milestones, and notes when present', () => {
    expect(parseAdvancementSection(undefined, 12)).toBeNull();

    const parsed = parseAdvancementSection(
      [
        'XP: 91200',
        'Level Adjustment: 1',
        '2026-12-20 - 200 - The battle of Brindol',
        '2026-12-21 - -500 - Scribed Scroll of Haste',
        'Level 13: Bard 13 | HP +5 | Skills: Bluff +1, Diplomacy +1',
        'Story note: Knighted by the Lord of Brindol'
      ],
      12 // HD 12 + LA 1 => ECL 13 (floor 78,000, next Lv 14 = 91,000)
    );

    expect(parsed).not.toBeNull();
    expect(parsed!.xp).toBe(91200);
    expect(parsed!.levelAdjustment).toBe(1);
    expect(parsed!.effectiveCharacterLevel).toBe(13);
    expect(parsed!.currentLevelFloor).toBe(78000);
    expect(parsed!.nextLevelXp).toBe(91000);
    expect(parsed!.xpToNextLevel).toBe(0);
    expect(parsed!.canLevelUp).toBe(true);
    expect(parsed!.attainableLevel).toBe(14);

    expect(parsed!.entries).toHaveLength(4);
    expect(parsed!.entries[0]).toEqual({
      kind: 'xp',
      date: '2026-12-20',
      amount: 200,
      comment: 'The battle of Brindol',
      rawLine: '2026-12-20 - 200 - The battle of Brindol'
    });
    expect(parsed!.entries[1]).toEqual({
      kind: 'xp',
      date: '2026-12-21',
      amount: -500,
      comment: 'Scribed Scroll of Haste',
      rawLine: '2026-12-21 - -500 - Scribed Scroll of Haste'
    });
    expect(parsed!.entries[2]).toEqual({
      kind: 'levelUp',
      level: 13,
      summary: 'Bard 13 | HP +5 | Skills: Bluff +1, Diplomacy +1',
      rawLine: 'Level 13: Bard 13 | HP +5 | Skills: Bluff +1, Diplomacy +1'
    });
    expect(parsed!.entries[3]).toEqual({
      kind: 'note',
      text: 'Story note: Knighted by the Lord of Brindol',
      rawLine: 'Story note: Knighted by the Lord of Brindol'
    });
  });

  test('3. Sheets without an Advancement section parse cleanly with advancement = null and reject UpdateXp', () => {
    const bessPath = path.join(TEST_SHEETS_DIR, 'bess_test.txt');
    const rep = GetCharacterRepByDocId(bessPath);
    expect(rep instanceof CharacterError).toBe(false);
    if (!(rep instanceof CharacterError)) {
      expect(rep.advancement).toBeNull();
    }

    const err = UpdateXp(bessPath, 200, 'add', 'Should fail without section');
    expect(err instanceof CharacterError).toBe(true);
  });

  test('4. UpdateXp mutates XP total (without /next suffix), appends dated comment entry, and flips canLevelUp across threshold', () => {
    const baseBess = fs.readFileSync(path.join(TEST_SHEETS_DIR, 'bess_test.txt'), 'utf8');
    // Bess is Bard 13 (next level 14 threshold = 91,000 XP)
    const sheetWithAdvancement = `${baseBess.trimEnd()}\n\nAdvancement:\nXP: 90500\n`;
    fs.writeFileSync(TEMP_ADV_SHEET, sheetWithAdvancement, 'utf8');

    const initial = GetCharacterRepByDocId(TEMP_ADV_SHEET);
    expect(initial instanceof CharacterError).toBe(false);
    if (initial instanceof CharacterError) return;
    expect(initial.advancement).not.toBeNull();
    expect(initial.advancement!.xp).toBe(90500);
    expect(initial.advancement!.nextLevelXp).toBe(91000);
    expect(initial.advancement!.canLevelUp).toBe(false);

    // Add 700 XP with comment -> crosses 91,000 threshold!
    const afterAdd = UpdateXp(TEMP_ADV_SHEET, 700, 'add', 'The battle of Brindol', '2026-12-20');
    expect(afterAdd instanceof CharacterError).toBe(false);
    if (afterAdd instanceof CharacterError) return;

    expect(afterAdd.advancement!.xp).toBe(91200);
    expect(afterAdd.advancement!.canLevelUp).toBe(true);
    expect(afterAdd.advancement!.attainableLevel).toBe(14);
    expect(afterAdd.advancement!.entries).toHaveLength(1);
    expect(afterAdd.advancement!.entries[0]).toEqual({
      kind: 'xp',
      date: '2026-12-20',
      amount: 700,
      comment: 'The battle of Brindol',
      rawLine: '2026-12-20 - +700 - The battle of Brindol'
    });

    const rawText = fs.readFileSync(TEMP_ADV_SHEET, 'utf8');
    expect(rawText).toContain('XP: 91200');
    expect(rawText).not.toContain('XP: 91200/');
    expect(rawText).toContain('2026-12-20 - +700 - The battle of Brindol');

    // Set total XP with comment
    const afterSet = UpdateXp(TEMP_ADV_SHEET, 92000, 'set', 'DM bonus', '2026-12-21');
    expect(afterSet instanceof CharacterError).toBe(false);
    if (afterSet instanceof CharacterError) return;
    expect(afterSet.advancement!.xp).toBe(92000);
    expect(afterSet.advancement!.entries).toHaveLength(2);
    expect(afterSet.advancement!.entries[1]).toEqual({
      kind: 'xp',
      date: '2026-12-21',
      amount: 800,
      comment: 'DM bonus',
      rawLine: '2026-12-21 - +800 - DM bonus'
    });
  });

  test('5. formatXpLogLine formats positive, negative, and commentless entries cleanly', () => {
    expect(formatXpLogLine('2026-12-20', 200, 'The battle of Brindol')).toBe('2026-12-20 - +200 - The battle of Brindol');
    expect(formatXpLogLine('2026-12-20', -500, 'Crafted Wand')).toBe('2026-12-20 - -500 - Crafted Wand');
    expect(formatXpLogLine('2026-12-20', 350)).toBe('2026-12-20 - +350');
  });

  test('6. renderAdvancementSection hides tab when null and renders XP, Next Level, Level-Up banner, and full log when present', () => {
    const originalDocument = (global as any).document;
    const tab = {
      style: { display: 'none' },
      textContent: 'Advancement',
      innerHTML: 'Advancement'
    };
    const section5 = {
      classList: { contains: () => false }
    };
    const container = {
      innerHTML: ''
    };
    const elements: Record<string, any> = {
      advancementTab: tab,
      section5,
      advancementContainer: container
    };

    (global as any).document = {
      getElementById: (id: string) => elements[id] || null
    };

    try {
      // Null -> tab remains hidden, container empty
      renderAdvancementSection(null);
      expect(tab.style.display).toBe('none');
      expect(container.innerHTML).toBe('');

      // Populated -> tab visible with Level Up badge, next level XP, and story entries
      const state = parseAdvancementSection(
        [
          'XP: 91200',
          '2026-12-20 - +700 - The battle of Brindol',
          'Level 13: Bard 13 | HP +5'
        ],
        13
      );
      renderAdvancementSection(state);

      expect(tab.style.display).toBe('');
      expect(tab.innerHTML).toContain('⬆');
      expect(container.innerHTML).toContain('91,200');
      expect(container.innerHTML).toContain('91,000');
      expect(container.innerHTML).toContain('advancementLevelUpBanner');
      expect(container.innerHTML).toContain('The battle of Brindol');
      expect(container.innerHTML).toContain('Level 13');
      expect(container.innerHTML).toContain('Bard 13 | HP +5');
    } finally {
      (global as any).document = originalDocument;
    }
  });
});
