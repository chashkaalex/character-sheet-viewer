import * as fs from 'fs';
import * as path from 'path';
import { Character, CharacterError } from '../../../server/character/character';
import {
  AddStatusToCharacter,
  GetCharacterByDocId,
  GetCharacterRepByDocId,
  GetLevelUpOptions,
  LevelUpCharacter,
  MoveInventoryItem,
  OnCastSpell,
  OnLongRest,
  OnPrepareSpell,
  OnUseAction,
  OnUseNumberAction,
  RemoveStatusFromCharacter,
  UpdateHp,
  UpdateXp,
  UsePotion
} from '../../../server/character/character_manipulation';
import { CharacterRep } from '../../../server/character/character_rep';
import { SpellSlotData } from '../../../server/character/common_types';
import { LevelUpChoices, LevelUpOptionsRep } from '../../../server/character/level_up';
import { AbilityName } from '../../../server/character/properties/abilities/ability_types';
import { oracleXpForLevel } from './phb35_oracle';

export interface DmgCheckpointExpectation {
  label: string;
  totalLevel: number;
  classes: Array<{ name: string; level: number }>;
  hp: { current?: number; max: number };
  ac: { normal: number; touch?: number; flatFooted?: number };
  saves: { Fort: number; Ref: number; Will: number };
  baseAbilities?: Partial<Record<AbilityName, number>>;
  effectiveAbilities?: Partial<Record<AbilityName, number>>;
  weapons?: Array<{
    nameContains: string;
    fullAttackSummary: string;
    dmgValue?: string;
    critValue?: string;
  }>;
  featCount?: number;
  requiredFeats?: string[];
  sneakAttackDice?: number;
  totalInvestedSkillPoints?: number;
  skillBonuses?: Record<string, number>;
  caster?: {
    className: 'Cleric' | 'Wizard';
    casterLevel: number;
    regularSlotsPerDay: number[]; // indices 0..9
    dmgSpellsPerDayString: string;
    verifyPreparedLinesSynced?: boolean;
  };
}

/**
 * Declarative Full-Lifecycle Test Runner operating strictly through real
 * `character_manipulation.ts` entry points on a temporary local character sheet.
 */
export class LifecycleRunner {
  public readonly docPath: string;

  constructor(slug: string, initialSheetText: string) {
    const tempDir = path.join(__dirname, '..', 'test_character_sheets', 'temp');
    if (!fs.existsSync(tempDir)) {
      fs.mkdirSync(tempDir, { recursive: true });
    }
    const uniqueSuffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    this.docPath = path.join(tempDir, `lifecycle_${slug}_${uniqueSuffix}.txt`);
    fs.writeFileSync(this.docPath, initialSheetText, 'utf8');
  }

  public dispose(): void {
    if (fs.existsSync(this.docPath)) {
      fs.unlinkSync(this.docPath);
    }
  }

  private unwrapRep(result: CharacterRep | CharacterError, context: string): CharacterRep {
    if (result instanceof CharacterError) {
      throw new Error(`[LifecycleRunner] ${context} failed: ${result.errorMessage} (${(result.parseErrors || []).join('; ')})`);
    }
    expect(result.parseSuccess).toBe(true);
    expect(result.parseErrors).toEqual([]);
    return result;
  }

  public getRep(forceRefresh = false): CharacterRep {
    return this.unwrapRep(GetCharacterRepByDocId(this.docPath, forceRefresh), 'GetCharacterRepByDocId');
  }

  public getCharacter(): Character {
    const res = GetCharacterByDocId(this.docPath);
    if (res instanceof CharacterError) {
      throw new Error(`[LifecycleRunner] GetCharacterByDocId failed: ${res.errorMessage}`);
    }
    return res;
  }

  public getRawSheetText(): string {
    return fs.readFileSync(this.docPath, 'utf8');
  }

  public addXp(amount: number, comment: string, dateStr = '2026-08-01'): CharacterRep {
    return this.unwrapRep(
      UpdateXp(this.docPath, amount, 'add', comment, dateStr),
      `UpdateXp(+${amount})`
    );
  }

  public grantXpForLevel(targetLevel: number, comment?: string, dateStr?: string): CharacterRep {
    const curRep = this.getRep();
    const curXp = curRep.advancement?.xp ?? 0;
    const targetXp = oracleXpForLevel(targetLevel);
    const delta = Math.max(0, targetXp - curXp);
    const msg = comment || `Milestone XP for Level ${targetLevel}`;
    const dt = dateStr || `2026-${String(Math.min(12, Math.ceil(targetLevel / 2))).padStart(2, '0')}-${String((targetLevel % 28) + 1).padStart(2, '0')}`;
    return this.addXp(delta, msg, dt);
  }

  public getLevelUpOptions(): LevelUpOptionsRep {
    const opts = GetLevelUpOptions(this.docPath);
    if (opts instanceof CharacterError) {
      throw new Error(`[LifecycleRunner] GetLevelUpOptions failed: ${opts.errorMessage}`);
    }
    return opts;
  }

  public levelUp(choices: LevelUpChoices): CharacterRep {
    const opts = this.getLevelUpOptions();
    if (!choices.skipXpCheck) {
      expect(opts.canLevelUpByXp).toBe(true);
    }
    return this.unwrapRep(
      LevelUpCharacter(this.docPath, choices),
      `LevelUpCharacter(${choices.className} -> total Lv ${opts.newLevel})`
    );
  }

  public equipFromBackpack(itemName: string): CharacterRep {
    return this.unwrapRep(
      MoveInventoryItem(this.docPath, itemName, 'Possessions', 'Battle Gear'),
      `equipFromPossessions(${itemName})`
    );
  }

  public unequipToBackpack(itemName: string): CharacterRep {
    return this.unwrapRep(
      MoveInventoryItem(this.docPath, itemName, 'Battle Gear', 'Possessions'),
      `unequipToPossessions(${itemName})`
    );
  }

  public swapGear(toUnequip: readonly string[], toEquip: readonly string[]): CharacterRep {
    let rep = this.getRep();
    for (const item of toUnequip) {
      rep = this.unequipToBackpack(item);
    }
    for (const item of toEquip) {
      rep = this.equipFromBackpack(item);
    }
    return rep;
  }

  public prepareSpell(
    casterClassName: string,
    spellLevel: string,
    slotIndex: number,
    spellName: string
  ): CharacterRep {
    const slotData: SpellSlotData = {
      casterClassName,
      spellLevel,
      slotIndex,
      spellName: '[o]',
      isUsed: false,
      isEmpty: true
    };
    return this.unwrapRep(
      OnPrepareSpell(this.docPath, slotData, spellName),
      `OnPrepareSpell(${casterClassName}, Lv ${spellLevel}#${slotIndex} = ${spellName})`
    );
  }

  public castPreparedSpell(
    casterClassName: string,
    spellLevel: string,
    slotIndex: number,
    spellName: string,
    target?: string,
    weaponName?: string
  ): CharacterRep {
    const slotData: SpellSlotData = {
      casterClassName,
      spellLevel,
      slotIndex,
      spellName,
      isUsed: false,
      isEmpty: false,
      ...(target ? { target } : {}),
      ...(weaponName ? { weaponName } : {})
    };
    return this.unwrapRep(
      OnCastSpell(this.docPath, slotData),
      `OnCastSpell(${casterClassName}, Lv ${spellLevel}#${slotIndex}: ${spellName})`
    );
  }

  public addStatus(statusName: string, duration = 10): CharacterRep {
    return this.unwrapRep(
      AddStatusToCharacter(this.docPath, statusName, duration),
      `AddStatusToCharacter(${statusName})`
    );
  }

  public removeStatus(statusName: string): CharacterRep {
    return this.unwrapRep(
      RemoveStatusFromCharacter(this.docPath, statusName),
      `RemoveStatusFromCharacter(${statusName})`
    );
  }

  public useAction(actionName: string, targets?: string[]): CharacterRep {
    return this.unwrapRep(
      OnUseAction(this.docPath, actionName, targets),
      `OnUseAction(${actionName})`
    );
  }

  public useNumberAction(actionName: string, value: number): CharacterRep {
    return this.unwrapRep(
      OnUseNumberAction(this.docPath, actionName, value),
      `OnUseNumberAction(${actionName}, ${value})`
    );
  }

  public inflictDamage(amount: number): CharacterRep {
    return this.unwrapRep(
      UpdateHp(this.docPath, amount, 'inflict'),
      `UpdateHp(inflict ${amount})`
    );
  }

  public cureDamage(amount: number): CharacterRep {
    return this.unwrapRep(
      UpdateHp(this.docPath, amount, 'cure'),
      `UpdateHp(cure ${amount})`
    );
  }

  public usePotion(potionName: string): CharacterRep {
    return this.unwrapRep(
      UsePotion(this.docPath, potionName),
      `UsePotion(${potionName})`
    );
  }

  public longRest(): CharacterRep {
    return this.unwrapRep(OnLongRest(this.docPath), 'OnLongRest');
  }

  /**
   * Comprehensive assertion against an official DMG 3.5 Chapter 4 + PHB 3.5 Oracle checkpoint.
   */
  public assertDmgCheckpoint(expected: DmgCheckpointExpectation): CharacterRep {
    const rep = this.getRep();
    const char = this.getCharacter();

    // 1. Level & Classes
    const totalLvl = rep.classes.reduce((s, c) => s + c.level, 0);
    expect(totalLvl).toBe(expected.totalLevel);
    expect(rep.classes).toEqual(expected.classes);

    // 2. Advancement milestone integrity
    expect(rep.advancement).not.toBeNull();
    const levelEntries = (rep.advancement?.entries || []).filter(e => e.kind === 'levelUp');
    expect(levelEntries).toHaveLength(expected.totalLevel - 1);

    // 3. HP
    expect(rep.hp.max).toBe(expected.hp.max);
    if (expected.hp.current !== undefined) {
      expect(rep.hp.current).toBe(expected.hp.current);
    }

    // 4. AC
    expect(rep.ac.bonus).toBe(expected.ac.normal);
    if (expected.ac.touch !== undefined) {
      expect(rep.ac.touch.bonus).toBe(expected.ac.touch);
    }
    if (expected.ac.flatFooted !== undefined) {
      expect(rep.ac.flatFooted.bonus).toBe(expected.ac.flatFooted);
    }

    // 5. Saving Throws (Fort / Ref / Will)
    expect(rep.saves.Fort.bonus).toBe(expected.saves.Fort);
    expect(rep.saves.Ref.bonus).toBe(expected.saves.Ref);
    expect(rep.saves.Will.bonus).toBe(expected.saves.Will);

    // 6. Base & Effective Ability Scores
    if (expected.baseAbilities) {
      for (const [ab, expScore] of Object.entries(expected.baseAbilities)) {
        expect(rep.abilities[ab].score).toBe(expScore);
      }
    }
    if (expected.effectiveAbilities) {
      for (const [ab, expTotal] of Object.entries(expected.effectiveAbilities)) {
        expect(rep.abilities[ab].currentScore).toBe(expTotal);
      }
    }

    // 7. Weapons & Iterative Full-Attack Strings
    if (expected.weapons) {
      for (const expW of expected.weapons) {
        const w = rep.weapons.find((cand: any) =>
          cand.name.toLowerCase().includes(expW.nameContains.toLowerCase())
        );
        expect(w).toBeDefined();
        expect(w.fullAttack.normal.summaryString).toBe(expW.fullAttackSummary);
        if (expW.dmgValue !== undefined) {
          expect(w.dmgValue).toBe(expW.dmgValue);
        }
        if (expW.critValue !== undefined) {
          expect(w.critValue).toBe(expW.critValue);
        }
      }
    }

    // 8. Feats
    if (expected.featCount !== undefined) {
      expect(char.feats.length).toBe(expected.featCount);
    }
    if (expected.requiredFeats) {
      for (const featName of expected.requiredFeats) {
        expect(char.HasFeat(featName)).toBe(true);
      }
    }

    // 9. Sneak Attack
    if (expected.sneakAttackDice !== undefined) {
      expect(rep.sneakAttack?.dice).toBe(expected.sneakAttackDice);
    }

    // 10. Skill Ranks / Skill Bonuses
    if (expected.totalInvestedSkillPoints !== undefined) {
      // For pure class-skill allocations (1 pt = 1 rank), sum of skill.score equals total skill points
      const totalRanks = char.skills.reduce((sum, sk) => sum + sk.score, 0);
      expect(totalRanks).toBe(expected.totalInvestedSkillPoints);
    }
    if (expected.skillBonuses) {
      for (const [skName, expBonus] of Object.entries(expected.skillBonuses)) {
        expect(rep.skills[skName]).toBeDefined();
        expect(rep.skills[skName].bonus).toBe(expBonus);
      }
    }

    // 11. Spellcasting (Slots per Day + Persisted Prepared Spells slot lines)
    if (expected.caster) {
      const casterEntry = (rep.spellCasting?.classSpellCastingData || []).find(
        (c: any) => c.className === expected.caster!.className
      );
      expect(casterEntry).toBeDefined();
      expect(casterEntry.level).toBe(expected.caster.casterLevel);
      expect(casterEntry.spellSlots).toEqual(expected.caster.regularSlotsPerDay);

      // Compute DMG spells-per-day string from actual rep
      const dmgParts: number[] = [];
      for (let lvl = 0; lvl <= 9; lvl++) {
        const reg = casterEntry.spellSlots[lvl] || 0;
        if (reg <= 0) break;
        const domainExtra = expected.caster.className === 'Cleric' && lvl >= 1 ? 1 : 0;
        dmgParts.push(reg + domainExtra);
      }
      expect(dmgParts.join('/')).toBe(expected.caster.dmgSpellsPerDayString);

      if (expected.caster.verifyPreparedLinesSynced) {
        for (let lvl = 0; lvl <= 9; lvl++) {
          const reg = casterEntry.spellSlots[lvl] || 0;
          if (reg <= 0) continue;
          const prepList = casterEntry.preparedSpells[String(lvl)] || [];
          expect(prepList.length).toBeGreaterThanOrEqual(reg);
          if (expected.caster.className === 'Cleric' && lvl >= 1) {
            const domList = casterEntry.preparedSpells[`${lvl} - domain`] || [];
            expect(domList.length).toBe(1);
          }
        }
      }
    }

    return rep;
  }
}
