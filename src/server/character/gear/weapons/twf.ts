import { ICharacter } from '@server/character/icharacter';
import { Weapon, MeleeWeapon } from './weapons';
import { BuildWeaponDamageVariants } from './weapon_extra_damage';
import { HookTarget, HookRegistry, HookToken } from '../../hooks/hook_registry';

export interface TwfBookingApi {
  enableReducedPenalties(source: string, condition?: () => boolean): void;
  grantOffHandIteratives(maxCount: number, source: string, condition?: () => boolean): void;
}

class TwfHookTarget implements HookTarget<TwfBookingApi> {
  public readonly id = 'twf';
  private _registry: HookRegistry;
  private _bookedReducedRules: Array<(() => boolean) | undefined> = [];
  private _bookedIterativeRules: Array<{ maxCount: number; condition?: () => boolean }> = [];

  public hasReducedPenalties = false;
  public maxOffHandIteratives = 1;

  public readonly api: TwfBookingApi = {
    enableReducedPenalties: (_source, condition) => {
      this._bookedReducedRules.push(condition);
    },
    grantOffHandIteratives: (maxCount, _source, condition) => {
      this._bookedIterativeRules.push({ maxCount, condition });
    }
  };

  constructor(registry: HookRegistry) {
    this._registry = registry;
  }

  public resolve(): void {
    this._registry.resolveNode('twf:hooks', () => {
      this.hasReducedPenalties = this._bookedReducedRules.some(cond => !cond || cond());
      let maxIter = 1;
      for (const entry of this._bookedIterativeRules) {
        if ((!entry.condition || entry.condition()) && entry.maxCount > maxIter) {
          maxIter = entry.maxCount;
        }
      }
      this.maxOffHandIteratives = maxIter;
    });
  }
}

export const TWF_HOOKS: HookToken<TwfBookingApi> = {
  id: 'twf',
  createTarget: (registry) => new TwfHookTarget(registry)
};

/**
 * TWF penalty data for a specific (main-hand, off-hand) weapon combination.
 */
export interface TwfCombination {
  mainWeaponIndex: number;
  offWeaponIndex: number;
  mainAttackBonus: number;
  offAttackBonus: number;
  mainPenalty: number;
  offPenalty: number;
  offDamageBonus: number;
  // Display strings
  mainAtkValue: string;
  offAtkValue: string;
  offDmgValue: string;
  sneakOffDmgValue?: string;
  // Tooltip strings
  mainAttackString: string;
  offAttackString: string;
  offDamageString: string;
  sneakOffDamageString?: string;
  rolzDmgRollMessage?: string;
  sneakRolzDmgRollMessage?: string;
}

/**
 * TWF data for a character. Null if the character doesn't have TWF feat.
 */
export interface TwfData {
  hasTWF: boolean;
  hasImprovedTWF: boolean;
  hasGreaterTWF: boolean;
  combinations: TwfCombination[];
}

/**
 * D&D 3.5 TWF penalty table.
 *
 * | Situation                          | Main Hand | Off-Hand |
 * |------------------------------------|-----------|----------|
 * | No TWF feat, one-handed off-hand   |    -6     |   -10    |
 * | No TWF feat, light off-hand        |    -4     |    -8    |
 * | TWF feat, one-handed off-hand      |    -4     |    -4    |
 * | TWF feat, light off-hand           |    -2     |    -2    |
 */
function getTwfPenalties(hasTWF: boolean, offHandIsLight: boolean): { mainPenalty: number; offPenalty: number } {
  if (hasTWF) {
    return offHandIsLight
      ? { mainPenalty: -2, offPenalty: -2 }
      : { mainPenalty: -4, offPenalty: -4 };
  } else {
    return offHandIsLight
      ? { mainPenalty: -4, offPenalty: -8 }
      : { mainPenalty: -6, offPenalty: -10 };
  }
}

/**
 * Determines if a weapon is eligible for off-hand TWF use (melee only).
 */
function isEligibleForTwf(weapon: Weapon): boolean {
  if (weapon instanceof MeleeWeapon) {
    return weapon.isEligibleForTwf();
  }
  return weapon.rangeType === 'Melee' && weapon.encumbrance !== 'Two-Handed';
}

/**
 * Off-hand damage gets half Str modifier (rounded down), plus all other bonuses
 * (enhancement, weapon-specific, feat damage).
 */
function calculateOffHandDamageBonus(weapon: Weapon, strModifier: number): number {
  const halfStr = Math.floor(strModifier / 2);
  const otherBonuses =
    weapon.damageBonus.globalDmgBonus.currentScore +
    weapon.damageBonus.rangeDmgBonus.currentScore +
    weapon.damageBonus.weaponSpecificBonus +
    weapon.damageBonus.featBonus.currentScore;
  return halfStr + otherBonuses;
}

/**
 * Calculates TWF data for a character. Returns null if the character doesn't
 * have the TWF feat or doesn't have enough melee weapons.
 */
export function calculateTwf(character: ICharacter, weapons: Weapon[]): TwfData | null {
  const twfTarget = character.hooks.getTarget(TWF_HOOKS) as TwfHookTarget | undefined;
  if (twfTarget) {
    twfTarget.resolve();
  }
  const hasTWF = Boolean(twfTarget?.hasReducedPenalties);
  const maxOffIteratives = twfTarget?.maxOffHandIteratives ?? 1;
  const hasImprovedTWF = maxOffIteratives >= 2;
  const hasGreaterTWF = maxOffIteratives >= 3;

  // Find melee weapons eligible for TWF
  const meleeWeapons = weapons
    .map((w, i) => ({ weapon: w, index: i }))
    .filter(entry => isEligibleForTwf(entry.weapon));

  if (meleeWeapons.length < 2) {
    return {
      hasTWF,
      hasImprovedTWF,
      hasGreaterTWF,
      combinations: []
    };
  }

  const strModifier = character.abilities.Str ? character.abilities.Str.modifier : 0;
  const sneakProp = character.GetModifiableProperty('sneakAttackDice');
  const charSneakDice = sneakProp ? sneakProp.currentScore : 0;
  const charSneakEffectsString = sneakProp ? sneakProp.EffectsString : '';
  const combinations: TwfCombination[] = [];

  // Generate all ordered (main, off) pairs
  for (const main of meleeWeapons) {
    for (const off of meleeWeapons) {
      if (main.index === off.index) continue;

      const offHandIsLight = off.weapon.isEffectiveLight;
      const { mainPenalty, offPenalty } = getTwfPenalties(hasTWF, offHandIsLight);

      const mainAttackBonus = main.weapon.attackBonus.bonus + mainPenalty;
      const offAttackBonus = off.weapon.attackBonus.bonus + offPenalty;
      const offDamageBonus = calculateOffHandDamageBonus(off.weapon, strModifier);

      // Format display values
      const mainAtkValue = `${mainAttackBonus}`;
      const offAtkValue = `${offAttackBonus}`;

      const offDice = (off.weapon.damage || '1d3').split(' ')[0];

      // Format tooltip strings (preserve full weapon attack/damage breakdown so buffs like Dervish Dance are visible)
      const extractBreakdown = (fullStr: string | undefined, fallbackBonus: number): string => {
        if (!fullStr) return `${fallbackBonus} base`;
        const colonIdx = fullStr.indexOf(':');
        return colonIdx !== -1 ? fullStr.slice(colonIdx + 1).trim() : fullStr;
      };
      const mainBreakdown = extractBreakdown(main.weapon.attackBonus.string, main.weapon.attackBonus.bonus);
      const offBreakdown = extractBreakdown(off.weapon.attackBonus.string, off.weapon.attackBonus.bonus);
      const offHandLabel = offHandIsLight ? 'light off-hand' : 'one-handed off-hand';

      const mainAttackString =
        `${mainAttackBonus}: ${mainBreakdown}, ${mainPenalty} TWF penalty (${offHandLabel})`;
      const offAttackString =
        `${offAttackBonus}: ${offBreakdown}, ${offPenalty} TWF penalty (${offHandLabel})`;

      const halfStr = Math.floor(strModifier / 2);
      const offDmgParts: string[] = [`${halfStr} Str (half of ${strModifier})`];
      if (off.weapon.damageBonus.weaponSpecificBonus !== 0) {
        offDmgParts.push(`+${off.weapon.damageBonus.weaponSpecificBonus} weapon`);
      }
      if (off.weapon.damageBonus.globalDmgBonus.EffectsString) {
        offDmgParts.push(off.weapon.damageBonus.globalDmgBonus.EffectsString);
      } else if (off.weapon.damageBonus.globalDmgBonus.currentScore !== 0) {
        offDmgParts.push(`+${off.weapon.damageBonus.globalDmgBonus.currentScore} global`);
      }
      if (off.weapon.damageBonus.rangeDmgBonus.EffectsString) {
        offDmgParts.push(off.weapon.damageBonus.rangeDmgBonus.EffectsString);
      } else if (off.weapon.damageBonus.rangeDmgBonus.currentScore !== 0) {
        offDmgParts.push(`+${off.weapon.damageBonus.rangeDmgBonus.currentScore} ${off.weapon.rangeType.toLowerCase()}`);
      }
      if (off.weapon.damageBonus.featBonus.EffectsString) {
        offDmgParts.push(off.weapon.damageBonus.featBonus.EffectsString);
      } else if (off.weapon.damageBonus.featBonus.currentScore !== 0) {
        offDmgParts.push(`+${off.weapon.damageBonus.featBonus.currentScore} feat`);
      }
      const baseOffDamageString = `${offDamageBonus}: ${offDmgParts.join(', ')}`;

      const dmgVariants = BuildWeaponDamageVariants(
        `${off.weapon.name} (OH)`,
        offDice,
        offDamageBonus,
        baseOffDamageString,
        off.weapon.additionalDamages || [],
        charSneakDice,
        charSneakEffectsString
      );

      combinations.push({
        mainWeaponIndex: main.index,
        offWeaponIndex: off.index,
        mainAttackBonus,
        offAttackBonus,
        mainPenalty,
        offPenalty,
        offDamageBonus,
        mainAtkValue,
        offAtkValue,
        offDmgValue: dmgVariants.dmgValue,
        sneakOffDmgValue: dmgVariants.sneakDmgValue,
        mainAttackString,
        offAttackString,
        offDamageString: dmgVariants.damageString,
        sneakOffDamageString: dmgVariants.sneakDamageString,
        rolzDmgRollMessage: dmgVariants.rolzDmgRollMessage,
        sneakRolzDmgRollMessage: dmgVariants.sneakRolzDmgRollMessage
      });
    }
  }

  return {
    hasTWF,
    hasImprovedTWF,
    hasGreaterTWF,
    combinations
  };
}
