import * as fs from 'fs';
import * as path from 'path';
import { Character, CharacterError } from '../../server/character/character';
import { ClassesData } from '../../server/classes_data/classes_general_data';
import {
  OnCastSpell,
  OnPrepareSpell,
  OnUseAction
} from '../../server/character/character_manipulation';

const TEMP_DIR = path.resolve(__dirname, 'test_character_sheets', 'temp');

function writeTempSheet(prefix: string, lines: string[]): string {
  if (!fs.existsSync(TEMP_DIR)) {
    fs.mkdirSync(TEMP_DIR, { recursive: true });
  }
  const filePath = path.join(TEMP_DIR, `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.txt`);
  fs.writeFileSync(filePath, lines.join('\n'), 'utf8');
  return filePath;
}

function buildCasterSheet(opts: {
  name: string;
  raceAndClass: string;
  abilities: { Str?: number; Dex?: number; Con?: number; Int?: number; Wis?: number; Cha?: number };
  skills?: string[];
  preparedSpells?: string[];
  spellsKnown?: string[];
}): string[] {
  const ab = { Str: 10, Dex: 14, Con: 12, Int: 10, Wis: 10, Cha: 10, ...opts.abilities };
  const mod = (v: number) => {
    const m = Math.floor((v - 10) / 2);
    return m >= 0 ? `+${m}` : `${m}`;
  };
  return [
    opts.name,
    `(${opts.raceAndClass})`,
    'Init: +2; Senses: Listen +0, Spot +0;',
    'BAb: +2; Grapple: +2; Hp: 25/25; Speed: 30 ft.',
    'Attack: +2 Quarterstaff.',
    'AC: 12, Touch 12, Flat-footed 10.',
    'Saves: Fort +2; Ref +3; Will +4.',
    `Str: ${ab.Str} (${mod(ab.Str)})`,
    `Dex: ${ab.Dex} (${mod(ab.Dex)})`,
    `Con: ${ab.Con} (${mod(ab.Con)})`,
    `Int: ${ab.Int} (${mod(ab.Int)})`,
    `Wis: ${ab.Wis} (${mod(ab.Wis)})`,
    `Cha: ${ab.Cha} (${mod(ab.Cha)})`,
    'Statuses:',
    'Feats:',
    'Special Abilities:',
    'Racial Traits:',
    'Bonus Abilities:',
    'Flaws, Traits, Quirks:',
    ...(opts.preparedSpells ? ['Prepared Spells:', ...opts.preparedSpells] : []),
    ...(opts.spellsKnown ? ['Spells Known:', ...opts.spellsKnown] : []),
    'Skills:',
    ...(opts.skills || ['Concentration (Con): 5', 'Spellcraft (Int): 5']),
    'Battle Gear:',
    'Quarterstaff',
    'Possessions:',
    'Personal Information'
  ];
}

describe('Step 6.3: Core Full Caster Classes (Wizard, Sorcerer, Druid)', () => {
  const tempFiles: string[] = [];

  afterEach(() => {
    while (tempFiles.length > 0) {
      const f = tempFiles.pop()!;
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }
  });

  test('ClassesData registers Wizard, Sorcerer, and Druid', () => {
    expect(ClassesData.has('Wizard')).toBe(true);
    expect(ClassesData.has('Sorcerer')).toBe(true);
    expect(ClassesData.has('Druid')).toBe(true);
  });

  test('Wizard (Level 5, Int 18): BAB +2, Will base +4, bonus Int slots, Scribe Scroll, and prepare/cast Fireball', () => {
    const sheetPath = writeTempSheet('wizard5', buildCasterSheet({
      name: 'Mialee',
      raceAndClass: 'Human Wizard 5',
      abilities: { Int: 18, Wis: 12 },
      preparedSpells: [
        'Wizard',
        'level 0',
        'Detect Magic',
        'level 1',
        'Mage Armor',
        'level 3',
        '[o]'
      ]
    }));
    tempFiles.push(sheetPath);

    const char = new Character(fs.readFileSync(sheetPath, 'utf8').split('\n'), sheetPath);
    char.ParseCharacter();

    expect(char.bab.currentScore).toBe(2);
    // Will: base 4 + 1 Wis = 5
    expect(char.saves.Will.currentScore).toBe(4);
    expect(char.saves.Will.bonus).toBe(5);
    expect(char.HasFeat('Scribe Scroll')).toBe(true);

    // Wizard 5 base slots: [4, 3, 2, 1]; Int 18 (+4) adds +1 to levels 1, 2, 3, 4 (only 1-3 unlocked)
    const wizSpells = char.spellCasting.GetSpellCasterClassData('Wizard')!;
    expect(wizSpells).not.toBeNull();
    expect(wizSpells.level.currentScore).toBe(5);
    expect(wizSpells.spellSlots[0]).toBe(4);
    expect(wizSpells.spellSlots[1]).toBe(4); // 3 + 1
    expect(wizSpells.spellSlots[2]).toBe(3); // 2 + 1
    expect(wizSpells.spellSlots[3]).toBe(2); // 1 + 1

    // Prepare Fireball in empty Level 3 slot 0, then cast it
    const prepRes = OnPrepareSpell(sheetPath, {
      casterClassName: 'Wizard',
      spellLevel: '3',
      slotIndex: 0,
      spellName: '[o]',
      isUsed: false,
      isEmpty: true
    }, 'Fireball');
    expect(prepRes instanceof CharacterError).toBe(false);

    const castRes = OnCastSpell(sheetPath, {
      casterClassName: 'Wizard',
      spellLevel: '3',
      slotIndex: 0,
      spellName: 'Fireball',
      isUsed: false,
      isEmpty: false,
      targets: ['Self']
    });
    expect(castRes instanceof CharacterError).toBe(false);
    const updatedContent = fs.readFileSync(sheetPath, 'utf8');
    expect(updatedContent).toContain('[x] Fireball');
  });

  test('Sorcerer (Level 6, Cha 18): Level 3 spontaneous slots, Spells Known parsed, and casting Haste decrements 3/4 -> 2/4', () => {
    const sheetPath = writeTempSheet('sorcerer6', buildCasterSheet({
      name: 'Hennet',
      raceAndClass: 'Human Sorcerer 6',
      abilities: { Cha: 18 },
      preparedSpells: [
        'Sorcerer',
        'level 0: 6/6',
        'level 1: 7/7',
        'level 2: 6/6',
        'level 3: 3/4'
      ],
      spellsKnown: [
        'Sorcerer',
        'level 1:',
        'Mage Armor',
        'level 3:',
        'Haste'
      ]
    }));
    tempFiles.push(sheetPath);

    const char = new Character(fs.readFileSync(sheetPath, 'utf8').split('\n'), sheetPath);
    char.ParseCharacter();

    expect(char.bab.currentScore).toBe(3);
    expect(char.saves.Will.currentScore).toBe(5);

    const sorcSpells = char.spellCasting.GetSpellCasterClassData('Sorcerer')!;
    expect(sorcSpells).not.toBeNull();
    expect(sorcSpells.level.currentScore).toBe(6);
    // Sorcerer 6 base: [6, 6, 5, 3]; Cha 18 (+4) adds +1 to lvl 1, 2, 3 -> [6, 7, 6, 4]
    expect(sorcSpells.spellSlots[3]).toBe(4);
    expect(sorcSpells.knownSpells['3'].some(s => s.spellName === 'Haste')).toBe(true);

    const castRes = OnCastSpell(sheetPath, {
      casterClassName: 'Sorcerer',
      spellLevel: '3',
      slotIndex: 0,
      spellName: 'Haste',
      isUsed: false,
      isEmpty: true,
      targets: ['Self']
    });
    expect(castRes instanceof CharacterError).toBe(false);
    const updatedContent = fs.readFileSync(sheetPath, 'utf8');
    expect(updatedContent).toMatch(/level 3:\s*2\/4/i);
  });

  test('Druid (Level 5, Wis 18): Nature Sense +2 to Knowledge (nature) & Survival, Wild Shape 1/day, and spontaneous Summon Nature\'s Ally III', () => {
    const sheetPath = writeTempSheet('druid5', buildCasterSheet({
      name: 'Vadania',
      raceAndClass: 'Human Druid 5',
      abilities: { Wis: 18, Int: 12 },
      skills: [
        'Knowledge (nature) (Int): 4',
        'Survival (Wis): 4',
        'Concentration (Con): 5'
      ],
      preparedSpells: [
        'Druid',
        'level 1',
        'Entangle',
        'level 3',
        'Cure Moderate Wounds'
      ]
    }));
    tempFiles.push(sheetPath);

    const char = new Character(fs.readFileSync(sheetPath, 'utf8').split('\n'), sheetPath);
    char.ParseCharacter();

    expect(char.bab.currentScore).toBe(3);
    expect(char.saves.Fort.currentScore).toBe(4);
    expect(char.saves.Will.currentScore).toBe(4);

    // Nature Sense: +2 to Knowledge (nature) (4 ranks + 1 Int + 2 Nature Sense = 7)
    // and +2 to Survival (4 ranks + 4 Wis + 2 Nature Sense = 10)
    const knowNature = char.skills.find(s => s.name === 'Knowledge (nature)')!;
    const survival = char.skills.find(s => s.name === 'Survival')!;
    expect(knowNature.bonus).toBe(7);
    expect(survival.bonus).toBe(10);

    // Druid 5 spell slots: base [5, 3, 2, 1] + Wis 18 (+4) bonus -> [5, 4, 3, 2]
    const druidSpells = char.spellCasting.GetSpellCasterClassData('Druid')!;
    expect(druidSpells).not.toBeNull();
    expect(druidSpells.spellSlots[3]).toBe(2);

    // Wild Shape action available at Druid 5 (1/day)
    expect(char.actions).toContain('Wild Shape');
    const wsRes = OnUseAction(sheetPath, 'Wild Shape');
    expect(wsRes instanceof CharacterError).toBe(false);
    if (!(wsRes instanceof CharacterError)) {
      expect(wsRes.statuses.some(s => s.name === 'Wild Shape')).toBe(true);
    }

    // Spontaneous conversion of prepared Level 3 spell into Summon Nature's Ally III
    const convRes = OnCastSpell(sheetPath, {
      casterClassName: 'Druid',
      spellLevel: '3',
      slotIndex: 0,
      spellName: 'Cure Moderate Wounds',
      isUsed: false,
      isEmpty: false,
      targets: ['Self'],
      spontaneousConvertTo: 'Summon Nature\'s Ally III'
    });
    expect(convRes instanceof CharacterError).toBe(false);
    const updatedContent = fs.readFileSync(sheetPath, 'utf8');
    expect(updatedContent).toContain('[x] Cure Moderate Wounds');
  });
});
