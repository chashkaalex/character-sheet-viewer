import * as fs from 'fs';
import * as path from 'path';
import { Character, CharacterError } from '../../server/character/character';
import { ClassesData } from '../../server/classes_data/classes_general_data';
import {
  GetCharacterByDocId,
  GetCharacterRepByDocId,
  OnUseAction,
  OnUseManeuver,
  OnRecoverManeuvers,
  RemoveAllStatusesFromCharacter
} from '../../server/character/character_manipulation';
import { CharacterRep } from '../../server/character/character_rep';
import { setCharacterRep } from '../../client/ts/state';
import { renderGeneralActionsUI } from '../../client/ts/spells/general_actions';

const TEMP_DIR = path.resolve(__dirname, 'test_character_sheets', 'temp');

function writeTempSheet(prefix: string, lines: string[]): string {
  if (!fs.existsSync(TEMP_DIR)) {
    fs.mkdirSync(TEMP_DIR, { recursive: true });
  }
  const filePath = path.join(TEMP_DIR, `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.txt`);
  fs.writeFileSync(filePath, lines.join('\n'), 'utf8');
  return filePath;
}

function buildMartialAdeptSheet(opts: {
  name: string;
  raceAndClass: string;
  abilities?: { Str?: number; Dex?: number; Con?: number; Int?: number; Wis?: number; Cha?: number };
  feats?: string[];
  maneuvers?: string[];
  battleGear?: string[];
}): string[] {
  const ab = { Str: 16, Dex: 14, Con: 14, Int: 14, Wis: 14, Cha: 10, ...(opts.abilities || {}) };
  const mod = (v: number) => {
    const m = Math.floor((v - 10) / 2);
    return m >= 0 ? `+${m}` : `${m}`;
  };
  return [
    opts.name,
    `(${opts.raceAndClass})`,
    'Init: +2; Senses: Listen +0, Spot +0;',
    'BAb: +5; Grapple: +8; Hp: 50/50; Speed: 30 ft.',
    'Attack: +8 Longsword.',
    'AC: 12, Touch 12, Flat-footed 10.',
    'Saves: Fort +4; Ref +2; Will +1.',
    `Str: ${ab.Str} (${mod(ab.Str)})`,
    `Dex: ${ab.Dex} (${mod(ab.Dex)})`,
    `Con: ${ab.Con} (${mod(ab.Con)})`,
    `Int: ${ab.Int} (${mod(ab.Int)})`,
    `Wis: ${ab.Wis} (${mod(ab.Wis)})`,
    `Cha: ${ab.Cha} (${mod(ab.Cha)})`,
    'Statuses:',
    'Feats:',
    ...(opts.feats || []),
    'Special Abilities:',
    'Racial Traits:',
    'Bonus Abilities:',
    'Flaws, Traits, Quirks:',
    ...(opts.maneuvers ? ['Readied Maneuvers:', ...opts.maneuvers] : []),
    'Skills:',
    'Concentration (Con): 5',
    'Battle Gear:',
    ...(opts.battleGear || ['Longsword']),
    'Possessions:',
    'Personal Information'
  ];
}

describe('Step 7.2: Tome of Battle — Single Active Stance Rule, Maneuvers & Warblade/Swordsage', () => {
  const tempFiles: string[] = [];

  afterEach(() => {
    while (tempFiles.length > 0) {
      const f = tempFiles.pop()!;
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }
  });

  test('1. Single Active Stance Rule: activating a new stance automatically removes the previous active stance', () => {
    // Use Naethan's sheet (Crusader with Stances and Maneuvers section)
    const naethanSrc = path.resolve(__dirname, 'test_character_sheets', 'naethan_test.txt');
    const sheetPath = writeTempSheet('naethan_stance', fs.readFileSync(naethanSrc, 'utf8').split('\n'));
    tempFiles.push(sheetPath);
    RemoveAllStatusesFromCharacter(sheetPath);

    const parsedNaethan = GetCharacterByDocId(sheetPath);
    expect(parsedNaethan instanceof CharacterError).toBe(false);
    if (parsedNaethan instanceof CharacterError) return;
    expect(parsedNaethan.parseWarnings).toEqual([]);
    expect(parsedNaethan.actions).toContain('Iron Guard\'s Glare Stance');
    expect(parsedNaethan.actions).toContain('Roots of the Mountain Stance');
    expect(parsedNaethan.actions).toContain('Bolstering Voice Stance');
    expect(parsedNaethan.maneuvers).toHaveLength(9);
    expect(parsedNaethan.maneuvers.find(m => m.name === 'White Raven Tactics')?.type).toBe('Boost');
    expect(parsedNaethan.maneuvers.find(m => m.name === 'Crusader\'s Strike')?.type).toBe('Strike');

    const r1 = OnUseAction(sheetPath, 'Iron Guard\'s Glare Stance');
    expect(r1 instanceof CharacterError).toBe(false);
    if (r1 instanceof CharacterError) return;
    expect(r1.statuses.some(s => s.name === 'Iron Guard\'s Glare Stance')).toBe(true);

    const r2 = OnUseAction(sheetPath, 'Roots of the Mountain Stance');
    expect(r2 instanceof CharacterError).toBe(false);
    if (r2 instanceof CharacterError) return;
    expect(r2.statuses.some(s => s.name === 'Roots of the Mountain Stance')).toBe(true);
    expect(r2.statuses.some(s => s.name === 'Iron Guard\'s Glare Stance')).toBe(false);
  });

  test('2. Readied Maneuvers parsing, expenditure via OnUseManeuver, double-use rejection, and encounter recovery via OnRecoverManeuvers', () => {
    const sheetPath = writeTempSheet('warblade_maneuvers', buildMartialAdeptSheet({
      name: 'Reshar',
      raceAndClass: 'Human Warblade 5',
      maneuvers: [
        'Steel Wind (Strike)',
        'Sudden Leap (Boost)',
        'Wall of Blades (Counter)'
      ]
    }));
    tempFiles.push(sheetPath);

    const char = new Character(fs.readFileSync(sheetPath, 'utf8').split('\n'), sheetPath);
    char.ParseCharacter();

    expect(char.maneuvers).toHaveLength(3);
    expect(char.maneuvers[0]).toMatchObject({ name: 'Steel Wind', type: 'Strike', isReadied: true, isAvailable: true, isExpended: false });
    expect(char.maneuvers[1]).toMatchObject({ name: 'Sudden Leap', type: 'Boost', isReadied: true, isAvailable: true, isExpended: false });
    expect(char.maneuvers[2]).toMatchObject({ name: 'Wall of Blades', type: 'Counter', isReadied: true, isAvailable: true, isExpended: false });

    // Expend Steel Wind
    const usedRes = OnUseManeuver(sheetPath, 'Steel Wind');
    expect(usedRes instanceof CharacterError).toBe(false);
    if (usedRes instanceof CharacterError) return;
    expect(usedRes.maneuvers?.find(m => m.name === 'Steel Wind')?.isExpended).toBe(true);
    expect(usedRes.maneuvers?.find(m => m.name === 'Sudden Leap')?.isExpended).toBe(false);

    // Using Steel Wind again while expended fails cleanly
    const dupRes = OnUseManeuver(sheetPath, 'Steel Wind');
    expect(dupRes instanceof CharacterError).toBe(true);

    // Recover all maneuvers for the encounter
    const recRes = OnRecoverManeuvers(sheetPath);
    expect(recRes instanceof CharacterError).toBe(false);
    if (recRes instanceof CharacterError) return;
    expect(recRes.maneuvers?.every(m => !m.isExpended)).toBe(true);
  });

  test('3. Warblade and Swordsage classes register and apply Battle Clarity (+Int to Ref), Quick to Act (+Init), and Swordsage AC Bonus (+Wis in light armor)', () => {
    expect(ClassesData.has('Warblade')).toBe(true);
    expect(ClassesData.has('Swordsage')).toBe(true);

    // Warblade 5 (Int 16 -> +3 Insight to Ref; base Ref 1 + 2 Dex + 3 Battle Clarity = 6)
    const wb = new Character(buildMartialAdeptSheet({
      name: 'Kael',
      raceAndClass: 'Human Warblade 5',
      abilities: { Str: 16, Dex: 14, Con: 14, Int: 16, Wis: 10, Cha: 10 }
    }));
    wb.ParseCharacter();
    expect(wb.bab.currentScore).toBe(5);
    expect(wb.saves.Ref.bonus).toBe(6);

    // Swordsage 5 (Wis 16 -> +3 AC in Light armor; Quick to Act +2 Init at lvl 5; 2 Dex + 2 Quick to Act = 4)
    const ss = new Character(buildMartialAdeptSheet({
      name: 'Li',
      raceAndClass: 'Human Swordsage 5',
      abilities: { Str: 12, Dex: 14, Con: 12, Int: 10, Wis: 16, Cha: 10 },
      battleGear: ['Chain Shirt', 'Longsword']
    }));
    ss.ParseCharacter();
    expect(ss.bab.currentScore).toBe(3);
    expect(ss.InitiativeBonus.bonus).toBe(4); // +2 Dex + 2 Quick to Act
    // AC: 10 base + 4 Chain Shirt + 2 Dex + 3 Wis (Swordsage AC Bonus) = 19
    expect(ss.ac.currentArmorClass).toBe(19);
  });

  test('4. Client Actions UI renders Maneuvers (x/y) tab next to Stances with Recover button and expended state', () => {
    const naethanSrc = path.resolve(__dirname, 'test_character_sheets', 'naethan_test.txt');
    const content = fs.readFileSync(naethanSrc, 'utf8')
      .replace('White Raven Tactics (Boost),', '[R][A] White Raven Tactics (Boost),');
    const sheetPath = writeTempSheet('naethan_ui_maneuvers', content.split('\n'));
    tempFiles.push(sheetPath);

    const mockContainer: any = {
      innerHTML: '',
      style: { display: '' },
      children: [] as any[],
      appendChild(child: any) {
        this.children.push(child);
        this.innerHTML += child.innerHTML || '';
      },
      querySelectorAll: () => []
    };
    const origDocument = (global as any).document;
    (global as any).document = {
      getElementById: (id: string) => (id === 'generalActionsContainer' ? mockContainer : null),
      createElement: () => ({
        id: '',
        className: '',
        innerHTML: '',
        querySelectorAll: () => []
      })
    };

    try {
      const rep = GetCharacterRepByDocId(sheetPath) as CharacterRep;
      setCharacterRep(rep);
      renderGeneralActionsUI();

      // Maneuvers tab appears immediately after Stances tab
      const html = mockContainer.innerHTML;
      const stanceIdx = html.indexOf('data-action-tab="stance"');
      const maneuversIdx = html.indexOf('data-action-tab="maneuvers"');
      expect(stanceIdx).toBeGreaterThan(-1);
      expect(maneuversIdx).toBeGreaterThan(stanceIdx);
      expect(html).toContain('Maneuvers (1/1)');
      expect(html).toContain('Readied: 1/5');
      expect(html).toContain('White Raven Tactics');
      expect(html).toContain('Boost');
      expect(html).toContain('onclick="recoverManeuvers()" disabled');

      // Expend White Raven Tactics and re-render
      const afterUse = OnUseManeuver(sheetPath, 'White Raven Tactics') as CharacterRep;
      setCharacterRep(afterUse);
      mockContainer.innerHTML = '';
      renderGeneralActionsUI();

      const updatedHtml = mockContainer.innerHTML;
      expect(updatedHtml).toContain('Maneuvers (0/1)');
      expect(updatedHtml).toContain('data-maneuver="White Raven Tactics" data-maneuver-type="Boost" data-readied="true" data-available="false" data-expended="true"');
      expect(updatedHtml).toContain('onclick="recoverManeuvers()">Recover Maneuvers</button>');
    } finally {
      (global as any).document = origDocument;
    }
  });
});
