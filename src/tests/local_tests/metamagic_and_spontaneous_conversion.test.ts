import * as fs from 'fs';
import * as path from 'path';
import {
  ExtractAndValidateSpell,
  ParseMetamagicSpellName,
  calculateSpellSaveDc,
  GetSpellSchool,
  GetSpellRange,
  GetSpellTarget,
  SpellsData,
  SpellTarget
} from '../../server/character/spells';
import {
  GetCharacterByDocId,
  GetCharacterRepByDocId,
  OnCastSpell
} from '../../server/character/character_manipulation';
import { CharacterError } from '../../server/character/character';
import { CharacterRep } from '../../server/character/character_rep';
import { adapter } from '../../server/character/adapter_selector';
import { setCharacterRep } from '../../client/ts/state';
import { renderMetamagicSelector, renderSpontaneousConversionSelector } from '../../client/ts/spells/spell_popup';

const SHEETS_DIR = path.resolve(__dirname, 'test_character_sheets');
const TEMP_DIR = path.resolve(SHEETS_DIR, 'temp');

function createTempSheet(sourceFileName: string, tempPrefix: string, transform?: (content: string) => string): string {
  if (!fs.existsSync(TEMP_DIR)) {
    fs.mkdirSync(TEMP_DIR, { recursive: true });
  }
  const srcPath = path.join(SHEETS_DIR, sourceFileName);
  let content = fs.readFileSync(srcPath, 'utf8');
  if (transform) {
    content = transform(content);
  }
  const tempPath = path.join(TEMP_DIR, `${tempPrefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.txt`);
  fs.writeFileSync(tempPath, content, 'utf8');
  return tempPath;
}

describe('Step 5.2: Metamagic Tags & Spontaneous Conversion', () => {
  const tempFiles: string[] = [];

  afterEach(() => {
    jest.restoreAllMocks();
    while (tempFiles.length > 0) {
      const f = tempFiles.pop()!;
      if (fs.existsSync(f)) {
        fs.unlinkSync(f);
      }
    }
  });

  describe('Metamagic Tag Parsing & Slot Validation', () => {
    test('ParseMetamagicSpellName parses single, stacked, and Heightened tags', () => {
      const ext = ParseMetamagicSpellName('[Extended] Shield of Faith');
      expect(ext.baseSpellName).toBe('Shield of Faith');
      expect(ext.metamagicMods).toEqual(['Extended']);
      expect(ext.slotAdjustment).toBe(1);

      const stacked = ParseMetamagicSpellName('[Silent] [Extended] Hold Person');
      expect(stacked.baseSpellName).toBe('Hold Person');
      expect(stacked.metamagicMods).toEqual(['Silent', 'Extended']);
      expect(stacked.slotAdjustment).toBe(2);

      const heightened = ParseMetamagicSpellName('[Heightened +2] Command');
      expect(heightened.baseSpellName).toBe('Command');
      expect(heightened.metamagicMods).toEqual(['Heightened +2']);
      expect(heightened.slotAdjustment).toBe(2);
      expect(heightened.heightenBonus).toBe(2);

      const quickened = ParseMetamagicSpellName('[Quickened] Divine Favor');
      expect(quickened.baseSpellName).toBe('Divine Favor');
      expect(quickened.slotAdjustment).toBe(4);
    });

    test('ExtractAndValidateSpell validates base spell level + metamagic slot adjustment', () => {
      // Shield of Faith is Cleric Level 1. Extended is +1 -> requires Level 2 slot.
      const validExt = ExtractAndValidateSpell('Cleric', 2, '2', '[Extended] Shield of Faith', []);
      expect(validExt.isValid).toBe(true);
      expect(validExt.extractedName).toBe('[Extended] Shield of Faith');
      expect(validExt.metamagicMods).toEqual(['Extended']);

      // In a Level 1 slot, [Extended] Shield of Faith is invalid (1 + 1 = 2 > 1).
      const invalidExt = ExtractAndValidateSpell('Cleric', 1, '1', '[Extended] Shield of Faith', []);
      expect(invalidExt.isValid).toBe(false);

      // [Silent] [Extended] Shield of Faith requires Level 3 slot (1 + 1 + 1 = 3).
      expect(ExtractAndValidateSpell('Cleric', 3, '3', '[Silent] [Extended] Shield of Faith', []).isValid).toBe(true);
      expect(ExtractAndValidateSpell('Cleric', 2, '2', '[Silent] [Extended] Shield of Faith', []).isValid).toBe(false);

      // [Quickened] Divine Favor (Level 1 + 4 = 5)
      expect(ExtractAndValidateSpell('Cleric', 5, '5', '[Quickened] Divine Favor', []).isValid).toBe(true);
      expect(ExtractAndValidateSpell('Cleric', 4, '4', '[Quickened] Divine Favor', []).isValid).toBe(false);

      // [Empowered] (+2), [Maximized] (+3), [Widened] (+3), [Still] (+1), [Enlarged] (+1)
      expect(ExtractAndValidateSpell('Cleric', 3, '3', '[Empowered] Cure Light Wounds', []).isValid).toBe(true);
      expect(ExtractAndValidateSpell('Cleric', 2, '2', '[Empowered] Cure Light Wounds', []).isValid).toBe(false);
      expect(ExtractAndValidateSpell('Cleric', 4, '4', '[Maximized] Cure Light Wounds', []).isValid).toBe(true);
      expect(ExtractAndValidateSpell('Cleric', 2, '2', '[Still] Shield of Faith', []).isValid).toBe(true);
      expect(ExtractAndValidateSpell('Cleric', 2, '2', '[Enlarged] Command', []).isValid).toBe(true);
      expect(ExtractAndValidateSpell('Cleric', 4, '4', '[Widened] Bless', []).isValid).toBe(true);
    });

    test('Spell metadata helpers resolve base spell info through metamagic tags', () => {
      expect(GetSpellSchool('[Extended] Doom')).toBe('Necromancy');
      expect(GetSpellRange('[Silent] Hold Person')).toBe('Medium');
      expect(GetSpellTarget('[Extended] Shield of Faith')).toBe(SpellTarget.OneCreature);
    });
  });

  describe('Extended Duration & Heightened Save DC (Prepared Cleric)', () => {
    test('Extended Shield of Faith in Level 2 slot doubles duration on cast', () => {
      const sheetPath = createTempSheet('thror_test.txt', 'thror_ext', content =>
        content.replace('Align Weapon\r\nAlign Weapon', '[Extended] Shield of Faith\r\nAlign Weapon')
          .replace('Align Weapon\nAlign Weapon', '[Extended] Shield of Faith\nAlign Weapon')
      );
      tempFiles.push(sheetPath);

      const char = GetCharacterByDocId(sheetPath);
      expect(char instanceof CharacterError).toBe(false);
      if (char instanceof CharacterError) return;

      const clericData = char.spellCasting.GetSpellCasterClassData('Cleric')!;
      const cl = clericData.level.currentScore;
      const lvl2 = clericData.preparedSpells['2'];
      expect(lvl2[0].spellName).toBe('[Extended] Shield of Faith');
      expect(lvl2[0].isValid).toBe(true);

      const castRes = OnCastSpell(sheetPath, {
        casterClassName: 'Cleric',
        spellLevel: '2',
        slotIndex: 0,
        spellName: '[Extended] Shield of Faith',
        isUsed: false,
        isEmpty: false,
        targets: ['Self']
      });
      expect(castRes instanceof CharacterError).toBe(false);
      if (castRes instanceof CharacterError) return;

      const sofStatus = castRes.statuses.find(s => s.name === 'Shield of Faith');
      expect(sofStatus).toBeDefined();
      // Normal duration = cl * 10 rounds; Extended doubles it to cl * 20 rounds.
      expect(sofStatus!.duration).toBe(cl * 10 * 2);
    });

    test('Heightened spell increases Save DC to prepared slot level while Silent does not', () => {
      const sheetPath = createTempSheet('thror_test.txt', 'thror_dc', content =>
        content
          .replace('Prayer', '[Heightened +2] Command')
          .replace('Invisibility Purge', '[Silent] Hold Person')
      );
      tempFiles.push(sheetPath);

      const char = GetCharacterByDocId(sheetPath);
      expect(char instanceof CharacterError).toBe(false);
      if (char instanceof CharacterError) return;

      const clericData = char.spellCasting.GetSpellCasterClassData('Cleric')!;
      const wisMod = clericData.ability!.modifier;

      // [Heightened +2] Command in Level 3 slot -> effective spell level 3
      const heightenedDc = calculateSpellSaveDc(char, clericData, 3, '[Heightened +2] Command');
      expect(heightenedDc.saveDc).toBe(10 + 3 + wisMod);

      // [Silent] Hold Person (base Level 2 + Silent +1) in Level 3 slot -> effective spell level stays 2!
      const silentDc = calculateSpellSaveDc(char, clericData, 3, '[Silent] Hold Person');
      expect(silentDc.saveDc).toBe(10 + 2 + wisMod);
    });
  });

  describe('Morty (Spontaneous Beguiler with Silent Spell)', () => {
    test('Morty exposes Silent Spell in availableMetamagic and consumes Level 2 slot when casting Level 1 spell silently', () => {
      const sheetPath = createTempSheet('morty_test.txt', 'morty_silent');
      tempFiles.push(sheetPath);

      const initialRep = GetCharacterRepByDocId(sheetPath) as CharacterRep;
      expect(initialRep instanceof CharacterError).toBe(false);

      // Morty has Silent Spell feat -> exposed in spellCasting.availableMetamagic
      const availMeta = (initialRep.spellCasting as any).availableMetamagic;
      expect(Array.isArray(availMeta)).toBe(true);
      expect(availMeta.some((m: any) => m.tag === 'Silent' && m.slotAdjustment === 1)).toBe(true);

      // Morty starts with level 1: 3/8, level 2: 7/7
      const castRes = OnCastSpell(sheetPath, {
        casterClassName: 'Beguiler',
        spellLevel: '1',
        slotIndex: 0,
        spellName: 'Expeditious Retreat',
        isUsed: false,
        isEmpty: true,
        targets: ['Self'],
        metamagicMods: ['Silent']
      });
      expect(castRes instanceof CharacterError).toBe(false);
      if (castRes instanceof CharacterError) return;

      // Level 1 should remain 3/8, while Level 2 decremented from 7/7 to 6/7!
      const updatedFile = fs.readFileSync(sheetPath, 'utf8');
      expect(updatedFile).toMatch(/level 1:\s*3\/8/i);
      expect(updatedFile).toMatch(/level 2:\s*6\/7/i);

      // Expeditious Retreat status should be active on Morty
      expect(castRes.statuses.some(s => s.name === 'Expeditious Retreat')).toBe(true);
    });

    test('Morty casting a Level 3 spell with Silent Spell fails cleanly because he has no Level 4 slots', () => {
      const sheetPath = createTempSheet('morty_test.txt', 'morty_silent_fail');
      tempFiles.push(sheetPath);

      const castRes = OnCastSpell(sheetPath, {
        casterClassName: 'Beguiler',
        spellLevel: '3',
        slotIndex: 0,
        spellName: 'Haste',
        isUsed: false,
        isEmpty: true,
        targets: ['Self'],
        metamagicMods: ['Silent']
      });
      expect(castRes instanceof CharacterError).toBe(true);
    });
  });

  describe('Cleric Spontaneous Cure Conversion & Rolz Healing Integration', () => {
    test('Cleric converts a prepared non-domain Level 2 spell into Cure Moderate Wounds and heals via Rolz', () => {
      const sheetPath = createTempSheet('thror_test.txt', 'thror_spont_cure', content =>
        content
          .replace(/Hp:\s*\d+\/\d+/i, 'Hp: 30/56')
          + '\nRolz Room ID: test-room\n'
      );
      tempFiles.push(sheetPath);

      const rolzSpy = jest.spyOn(adapter, 'PostRollToRolz').mockReturnValue(
        JSON.stringify({
          message: {
            content: {
              items: [{ type: 'dicemsg', result: 14, details: '2d8+10 = (2+2)+10' }]
            }
          }
        })
      );

      const char = GetCharacterByDocId(sheetPath);
      expect(char instanceof CharacterError).toBe(false);
      if (char instanceof CharacterError) return;
      const clericCl = char.spellCasting.GetSpellCasterClassData('Cleric')!.level.currentScore;
      const expectedBonus = Math.min(clericCl, 10);

      // Thror has Align Weapon at Level 2 slot 0
      const castRes = OnCastSpell(sheetPath, {
        casterClassName: 'Cleric',
        spellLevel: '2',
        slotIndex: 0,
        spellName: 'Align Weapon',
        isUsed: false,
        isEmpty: false,
        targets: ['Self'],
        spontaneousConvertTo: 'Cure Moderate Wounds'
      });

      expect(castRes instanceof CharacterError).toBe(false);
      if (castRes instanceof CharacterError) return;

      // Original Align Weapon slot is marked [x] used
      const fileContent = fs.readFileSync(sheetPath, 'utf8');
      expect(fileContent).toContain('[x] Align Weapon');

      // Rolz was called with 2d8+<min(CL, 10)>
      expect(rolzSpy).toHaveBeenCalledWith(
        'test-room',
        expect.stringContaining(`2d8+${expectedBonus}`),
        expect.any(String)
      );

      // HP healed from 30 -> 44
      expect(castRes.hp.current).toBe(44);
      expect(castRes.mutationMessage).toContain('Cure Moderate Wounds');
      expect(castRes.mutationMessage).toContain('14');
    });

    test('Cleric cannot spontaneously convert a Domain slot', () => {
      const sheetPath = createTempSheet('thror_test.txt', 'thror_domain_reject');
      tempFiles.push(sheetPath);

      const castRes = OnCastSpell(sheetPath, {
        casterClassName: 'Cleric',
        spellLevel: '1 - domain',
        slotIndex: 0,
        spellName: 'Enlarge Person',
        isUsed: false,
        isEmpty: false,
        targets: ['Self'],
        spontaneousConvertTo: 'Cure Light Wounds'
      });
      expect(castRes instanceof CharacterError).toBe(true);
    });

    test('Cleric cannot spontaneously convert a Level 1 slot into a Level 2 Cure spell', () => {
      const sheetPath = createTempSheet('thror_test.txt', 'thror_level_reject');
      tempFiles.push(sheetPath);

      const castRes = OnCastSpell(sheetPath, {
        casterClassName: 'Cleric',
        spellLevel: '1',
        slotIndex: 0,
        spellName: 'Divine Favor',
        isUsed: false,
        isEmpty: false,
        targets: ['Self'],
        spontaneousConvertTo: 'Cure Moderate Wounds'
      });
      expect(castRes instanceof CharacterError).toBe(true);
    });

    test('Healing domain grants +1 caster level to Cure spells when rolling healing', () => {
      // Modify Thror to have Healing domain instead of Strength domain and test Cure Serious Wounds (cap +15)
      const sheetPath = createTempSheet('thror_test.txt', 'thror_healing_domain', content =>
        content
          .replace(/Hp:\s*\d+\/\d+/i, 'Hp: 30/56')
          .replace(/Domains\s*\([^)]+\)/i, 'Domains (Healing, Protection)')
          + '\nRolz Room ID: test-room\n'
      );
      tempFiles.push(sheetPath);

      const rolzSpy = jest.spyOn(adapter, 'PostRollToRolz').mockReturnValue(
        JSON.stringify({
          message: {
            content: {
              items: [{ type: 'dicemsg', result: 22, details: '3d8+11 = (4+4+3)+11' }]
            }
          }
        })
      );

      const char = GetCharacterByDocId(sheetPath);
      expect(char instanceof CharacterError).toBe(false);
      if (char instanceof CharacterError) return;
      const clericCl = char.spellCasting.GetSpellCasterClassData('Cleric')!.level.currentScore;
      const expectedWithDomain = Math.min(clericCl + 1, 15);

      const castRes = OnCastSpell(sheetPath, {
        casterClassName: 'Cleric',
        spellLevel: '3',
        slotIndex: 0,
        spellName: 'Prayer',
        isUsed: false,
        isEmpty: false,
        targets: ['Self'],
        spontaneousConvertTo: 'Cure Serious Wounds'
      });

      expect(castRes instanceof CharacterError).toBe(false);
      expect(rolzSpy).toHaveBeenCalledWith(
        'test-room',
        expect.stringContaining(`3d8+${expectedWithDomain}`),
        expect.any(String)
      );
    });

    test('Cure spell formulas exist in SpellsData (Cure Minor/Light/Moderate/Serious/Critical Wounds and Heal)', () => {
      expect(SpellsData['Cure Minor Wounds']?.healFormula?.(5)).toBe('1');
      expect(SpellsData['Cure Light Wounds']?.healFormula?.(3)).toBe('1d8+3');
      expect(SpellsData['Cure Light Wounds']?.healFormula?.(10)).toBe('1d8+5');
      expect(SpellsData['Cure Moderate Wounds']?.healFormula?.(8)).toBe('2d8+8');
      expect(SpellsData['Cure Moderate Wounds']?.healFormula?.(15)).toBe('2d8+10');
      expect(SpellsData['Cure Serious Wounds']?.healFormula?.(12)).toBe('3d8+12');
      expect(SpellsData['Cure Critical Wounds']?.healFormula?.(18)).toBe('4d8+18');
      expect(SpellsData['Heal']?.healFormula?.(11)).toBe('110');
      expect(SpellsData['Heal']?.healFormula?.(20)).toBe('150');
    });
  });

  describe('Client Spell Popup UI Helpers', () => {
    test('renderMetamagicSelector enables Silent for Morty on Level 1 spell and disables it on Level 3 spell (no Level 4 slots)', () => {
      const sheetPath = createTempSheet('morty_test.txt', 'morty_ui_meta');
      tempFiles.push(sheetPath);
      const rep = GetCharacterRepByDocId(sheetPath) as CharacterRep;
      setCharacterRep(rep);

      const lvl1Html = renderMetamagicSelector(1, 'Beguiler');
      expect(lvl1Html).toContain('name="spellMetamagic"');
      expect(lvl1Html).toContain('value="Silent"');
      expect(lvl1Html).toContain('Silent (+1 lvl → lvl 2)');
      expect(lvl1Html).not.toContain('disabled');

      const lvl3Html = renderMetamagicSelector(3, 'Beguiler');
      expect(lvl3Html).toContain('value="Silent"');
      expect(lvl3Html).toContain('disabled');
      expect(lvl3Html).toContain('no lvl 4 slots');
    });

    test('renderSpontaneousConversionSelector renders Cure/Inflict dropdown for Cleric non-domain slot and omits it for domain slot', () => {
      const sheetPath = createTempSheet('thror_test.txt', 'thror_ui_conv');
      tempFiles.push(sheetPath);
      const rep = GetCharacterRepByDocId(sheetPath) as CharacterRep;
      setCharacterRep(rep);

      const nonDomainHtml = renderSpontaneousConversionSelector({
        casterClass: 'Cleric',
        level: 2,
        slot: 0,
        spell: 'Align Weapon',
        isDomain: false,
        isUsed: false,
        isValid: true,
        preparation: 'In Advance'
      });
      expect(nonDomainHtml).toContain('id="spontaneousConvertSelect"');
      expect(nonDomainHtml).toContain('Convert to Cure Moderate Wounds');

      const domainHtml = renderSpontaneousConversionSelector({
        casterClass: 'Cleric',
        level: 2,
        slot: 0,
        spell: 'Bull\'s Strength',
        isDomain: true,
        isUsed: false,
        isValid: true,
        preparation: 'In Advance'
      });
      expect(domainHtml).toBe('');
    });
  });
});
