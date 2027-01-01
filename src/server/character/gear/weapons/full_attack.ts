import { ICharacter } from '@server/character/icharacter';
import { Weapon } from './weapons';
import { ClassesData } from '../../../classes_data/classes_general_data';
import { BuildRolzDamageMessage } from './weapon_extra_damage';
import { HookTarget, HookRegistry, HookToken } from '../../hooks/hook_registry';

export interface ExtraAttackBooking {
  id: string;
  /** Short label used in primary tooltip penalty note (e.g. 'flurry' or 'Rapid Shot') */
  penaltyLabel?: string;
  /** Tooltip description for the extra attack entry (e.g. 'Flurry extra attack', 'Rapid Shot extra attack', 'Haste extra attack') */
  extraAttackTooltip: string;
  /** Tooltip description for TWF main-hand extra attack (e.g. 'Haste extra attack (main hand)') */
  twfExtraAttackTooltip?: string;
  /** Rolz tag appended to weapon name (e.g. 'Flurry Attack', 'Rapid Shot Attack', 'Haste Attack') */
  rolzTag: string;
  count: number | (() => number);
  attackPenalty: number | (() => number);
  appliesToTwf?: boolean;
  exclusiveGroup?: string;
  priority?: number;
  weaponPredicate?: (weapon: Readonly<Weapon>) => boolean;
}

export interface FullAttackBookingApi {
  bookExtraAttack(rule: ExtraAttackBooking): void;
}

interface ResolvedExtraAttackRule {
  id: string;
  penaltyLabel?: string;
  extraAttackTooltip: string;
  twfExtraAttackTooltip?: string;
  rolzTag: string;
  count: number;
  attackPenalty: number;
  appliesToTwf: boolean;
  exclusiveGroup?: string;
  priority: number;
  weaponPredicate?: (weapon: Readonly<Weapon>) => boolean;
}

class FullAttackHookTarget implements HookTarget<FullAttackBookingApi> {
  public readonly id = 'fullAttack';
  private _registry: HookRegistry;
  private _bookedRules: ExtraAttackBooking[] = [];
  public resolvedRules: ResolvedExtraAttackRule[] = [];

  public readonly api: FullAttackBookingApi = {
    bookExtraAttack: (rule) => {
      this._bookedRules.push(rule);
    }
  };

  constructor(registry: HookRegistry) {
    this._registry = registry;
  }

  public resolve(): void {
    this._registry.resolveNode('fullAttack:rules', () => {
      this.resolvedRules = this._bookedRules.map(r => ({
        id: r.id,
        penaltyLabel: r.penaltyLabel,
        extraAttackTooltip: r.extraAttackTooltip,
        twfExtraAttackTooltip: r.twfExtraAttackTooltip,
        rolzTag: r.rolzTag,
        count: typeof r.count === 'function' ? r.count() : r.count,
        attackPenalty: typeof r.attackPenalty === 'function' ? r.attackPenalty() : r.attackPenalty,
        appliesToTwf: Boolean(r.appliesToTwf),
        exclusiveGroup: r.exclusiveGroup,
        priority: r.priority ?? 0,
        weaponPredicate: r.weaponPredicate
      }));
    });
  }
}

export const FULL_ATTACK_HOOKS: HookToken<FullAttackBookingApi> = {
  id: 'fullAttack',
  createTarget: (registry) => new FullAttackHookTarget(registry)
};

function selectActiveExtraAttackRules(
  character: ICharacter,
  weapon: Readonly<Weapon>,
  forTwf: boolean
): ResolvedExtraAttackRule[] {
  const target = character.hooks.getTarget(FULL_ATTACK_HOOKS) as FullAttackHookTarget | undefined;
  if (!target) return [];
  target.resolve();

  const matching = target.resolvedRules.filter(r => {
    if (r.count <= 0) return false;
    if (forTwf && !r.appliesToTwf) return false;
    if (r.weaponPredicate && !r.weaponPredicate(weapon)) return false;
    return true;
  });

  const winningByGroup = new Map<string, ResolvedExtraAttackRule>();
  const ungrouped: ResolvedExtraAttackRule[] = [];

  for (const r of matching) {
    if (!r.exclusiveGroup) {
      ungrouped.push(r);
    } else {
      const prev = winningByGroup.get(r.exclusiveGroup);
      if (!prev || r.priority > prev.priority) {
        winningByGroup.set(r.exclusiveGroup, r);
      }
    }
  }

  return [...Array.from(winningByGroup.values()), ...ungrouped];
}

function formatOrdinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1: return `${n}st`;
    case 2: return `${n}nd`;
    case 3: return `${n}rd`;
    default: return `${n}th`;
  }
}

export interface FullAttackEntry {
  atkValue: string;
  dmgValue: string;
  tooltip: string;
  rolzAtkRollMessage?: string;
  rolzDmgRollMessage?: string;
}

export interface FullAttackSequence {
  attacks: FullAttackEntry[];
  summaryString: string;
}

export interface WeaponFullAttackData {
  normal: FullAttackSequence;
  twfMain: Record<number, FullAttackSequence>; // keyed by offWeaponIndex
  twfOff: Record<number, FullAttackSequence>;  // keyed by mainWeaponIndex
}

/**
 * Calculates the base BAB from character.bab (including true BAB effects like Divine Power).
 */
export function getBaseBab(character: ICharacter): number {
  if (character.bab) {
    return character.bab.currentScore;
  }
  let baseBab = 0;
  if (!character.classes) return 0;
  for (const charClass of character.classes) {
    const classData = ClassesData.get(charClass.name);
    if (classData && classData.levelTable[charClass.level]) {
      baseBab += classData.levelTable[charClass.level].bab || 0;
    }
  }
  return baseBab;
}

/**
 * Calculates the number of iterative attacks based on D&D 3.5 rules.
 */
function getNumIterativeAttacks(bab: number): number {
  if (bab <= 0) return 1;
  return Math.min(4, Math.max(1, Math.floor((bab - 1) / 5) + 1));
}

/**
 * Formats the attack bonus to include a "+" if positive.
 */
function formatAtkBonus(bonus: number): string {
  return bonus >= 0 ? `+${bonus}` : `${bonus}`;
}

/**
 * Formats the damage bonus display.
 */
function formatDmgValue(dice: string, bonus: number): string {
  if (bonus === 0) return dice;
  const sign = bonus > 0 ? '+' : '-';
  return `${dice} ${sign} ${Math.abs(bonus)}`;
}

function getFullDmgValue(weapon: Weapon, baseDmg: string): string {
  if (weapon.additionalDamageFormula) {
    return `${baseDmg} ${weapon.additionalDamageFormula}`;
  }
  return baseDmg;
}

function extractAttackBreakdown(weapon: Weapon): string {
  const fullStr = weapon.attackBonus?.string;
  if (!fullStr) return `${weapon.attackBonus?.bonus ?? 0} normal`;
  const colonIdx = fullStr.indexOf(':');
  return colonIdx !== -1 ? fullStr.slice(colonIdx + 1).trim() : fullStr;
}

/**
 * Calculates the normal full attack sequence (no TWF).
 */
export function calculateNormalFullAttack(weapon: Weapon, character: ICharacter): FullAttackSequence {
  const baseBab = getBaseBab(character);
  const activeExtraRules = selectActiveExtraAttackRules(character, weapon, false);

  const totalExtraPenalty = activeExtraRules.reduce((sum, r) => sum + r.attackPenalty, 0);

  // Iterative attacks from BAB
  const numIteratives = getNumIterativeAttacks(baseBab);
  const attacks: FullAttackEntry[] = [];

  const weaponBaseAtk = weapon.attackBonus.bonus;
  const weaponDmgBonus = weapon.damageBonus.bonus;
  const dice = (weapon.damage || '1d3').split(' ')[0];
  const fullDmgValue = getFullDmgValue(weapon, formatDmgValue(dice, weaponDmgBonus));
  const dmgRoll = weapon.rolzDmgRollMessage || BuildRolzDamageMessage(weapon.name, dice, weaponDmgBonus, weapon.additionalDamages || []);

  // 1. Primary attack and extra attacks (booked via FULL_ATTACK_HOOKS)
  const highestBonus = weaponBaseAtk + totalExtraPenalty;
  const weaponBreakdown = extractAttackBreakdown(weapon);
  const penaltyNotes = activeExtraRules
    .filter(r => r.attackPenalty !== 0 && r.penaltyLabel)
    .map(r => `, -${Math.abs(r.attackPenalty)} ${r.penaltyLabel} penalty`)
    .join('');

  attacks.push({
    atkValue: formatAtkBonus(highestBonus),
    dmgValue: fullDmgValue,
    tooltip: `${highestBonus}: ${weaponBreakdown}${penaltyNotes}`,
    rolzAtkRollMessage: `#d20${highestBonus >= 0 ? '+' : ''}${highestBonus} #${weapon.name} Attack`,
    rolzDmgRollMessage: dmgRoll
  });

  for (const extraRule of activeExtraRules) {
    for (let i = 0; i < extraRule.count; i++) {
      attacks.push({
        atkValue: formatAtkBonus(highestBonus),
        dmgValue: fullDmgValue,
        tooltip: `${highestBonus}: ${extraRule.extraAttackTooltip} (${weaponBreakdown}${penaltyNotes})`,
        rolzAtkRollMessage: `#d20${highestBonus >= 0 ? '+' : ''}${highestBonus} #${weapon.name} ${extraRule.rolzTag}`,
        rolzDmgRollMessage: dmgRoll
      });
    }
  }

  // 2. Iterative attacks (2nd, 3rd, 4th at -5, -10, -15 penalties)
  for (let i = 1; i < numIteratives; i++) {
    const penalty = -5 * i;
    const bonus = highestBonus + penalty;
    attacks.push({
      atkValue: formatAtkBonus(bonus),
      dmgValue: fullDmgValue,
      tooltip: `${bonus}: ${weaponBreakdown}${penaltyNotes}, ${penalty} iterative (${formatOrdinal(i + 1)})`,
      rolzAtkRollMessage: `#d20${bonus >= 0 ? '+' : ''}${bonus} #${weapon.name} Attack (${formatOrdinal(i + 1)})`,
      rolzDmgRollMessage: dmgRoll
    });
  }

  const summaryString = attacks.map(a => a.atkValue).join('/');

  return {
    attacks,
    summaryString
  };
}

/**
 * Calculates the TWF full attack sequences.
 */
export function calculateTwfFullAttack(
  character: ICharacter,
  weapons: Weapon[],
  twfData: any
): { twfMain: Record<number, Record<number, FullAttackSequence>>; twfOff: Record<number, Record<number, FullAttackSequence>> } {
  const twfMain: Record<number, Record<number, FullAttackSequence>> = {};
  const twfOff: Record<number, Record<number, FullAttackSequence>> = {};

  if (!twfData || !twfData.combinations) {
    return { twfMain, twfOff };
  }

  const baseBab = getBaseBab(character);
  const numIteratives = getNumIterativeAttacks(baseBab);

  twfData.combinations.forEach((combo: any) => {
    const mainWeapon = weapons[combo.mainWeaponIndex];
    const offWeapon = weapons[combo.offWeaponIndex];
    const activeTwfExtraRules = selectActiveExtraAttackRules(character, mainWeapon, true);

    // Compute main-hand sequence
    const mainAttacks: FullAttackEntry[] = [];
    const mainBaseAtk = mainWeapon.attackBonus.bonus;
    const mainDmgBonus = mainWeapon.damageBonus.bonus;
    const mainDice = (mainWeapon.damage || '1d3').split(' ')[0];
    const mainHighestBonus = mainBaseAtk + combo.mainPenalty;
    const mainFullDmgVal = getFullDmgValue(mainWeapon, formatDmgValue(mainDice, mainDmgBonus));
    const mainDmgRoll = mainWeapon.rolzDmgRollMessage || BuildRolzDamageMessage(mainWeapon.name, mainDice, mainDmgBonus, mainWeapon.additionalDamages || []);

    // MH 1st attack
    const mainBreakdown = extractAttackBreakdown(mainWeapon);
    mainAttacks.push({
      atkValue: formatAtkBonus(mainHighestBonus),
      dmgValue: mainFullDmgVal,
      tooltip: `${mainHighestBonus}: ${mainBreakdown}, ${combo.mainPenalty} TWF penalty`,
      rolzAtkRollMessage: `#d20${mainHighestBonus >= 0 ? '+' : ''}${mainHighestBonus} #${mainWeapon.name} Attack (MH)`,
      rolzDmgRollMessage: mainDmgRoll
    });

    // Extra attacks applicable to TWF (e.g. Haste booked via FULL_ATTACK_HOOKS)
    for (const extraRule of activeTwfExtraRules) {
      for (let i = 0; i < extraRule.count; i++) {
        mainAttacks.push({
          atkValue: formatAtkBonus(mainHighestBonus),
          dmgValue: mainFullDmgVal,
          tooltip: `${mainHighestBonus}: ${extraRule.twfExtraAttackTooltip || extraRule.extraAttackTooltip} (${mainBreakdown}, ${combo.mainPenalty} TWF penalty)`,
          rolzAtkRollMessage: `#d20${mainHighestBonus >= 0 ? '+' : ''}${mainHighestBonus} #${mainWeapon.name} ${extraRule.rolzTag} (MH)`,
          rolzDmgRollMessage: mainDmgRoll
        });
      }
    }

    // MH Iterative attacks
    for (let i = 1; i < numIteratives; i++) {
      const penalty = -5 * i;
      const bonus = mainHighestBonus + penalty;
      mainAttacks.push({
        atkValue: formatAtkBonus(bonus),
        dmgValue: mainFullDmgVal,
        tooltip: `${bonus}: ${mainBreakdown}, ${combo.mainPenalty} TWF penalty, ${penalty} MH iterative (${formatOrdinal(i + 1)})`,
        rolzAtkRollMessage: `#d20${bonus >= 0 ? '+' : ''}${bonus} #${mainWeapon.name} Attack (MH ${formatOrdinal(i + 1)})`,
        rolzDmgRollMessage: mainDmgRoll
      });
    }

    if (!twfMain[combo.mainWeaponIndex]) {
      twfMain[combo.mainWeaponIndex] = {};
    }
    twfMain[combo.mainWeaponIndex][combo.offWeaponIndex] = {
      attacks: mainAttacks,
      summaryString: mainAttacks.map(a => a.atkValue).join('/')
    };

    // Compute off-hand sequence
    const offAttacks: FullAttackEntry[] = [];
    const offBaseAtk = offWeapon.attackBonus.bonus;
    const offDice = (offWeapon.damage || '1d3').split(' ')[0];
    const offHighestBonus = offBaseAtk + combo.offPenalty;
    const offFullDmgVal = getFullDmgValue(offWeapon, formatDmgValue(offDice, combo.offDamageBonus));
    const offDmgRoll = combo.rolzDmgRollMessage || BuildRolzDamageMessage(`${offWeapon.name} (OH)`, offDice, combo.offDamageBonus, offWeapon.additionalDamages || []);

    // OH 1st attack
    const offBreakdown = extractAttackBreakdown(offWeapon);
    offAttacks.push({
      atkValue: formatAtkBonus(offHighestBonus),
      dmgValue: offFullDmgVal,
      tooltip: `${offHighestBonus}: ${offBreakdown}, ${combo.offPenalty} TWF penalty`,
      rolzAtkRollMessage: `#d20${offHighestBonus >= 0 ? '+' : ''}${offHighestBonus} #${offWeapon.name} Attack (OH)`,
      rolzDmgRollMessage: offDmgRoll
    });

    // OH 2nd attack (Improved TWF)
    if (twfData.hasImprovedTWF) {
      const bonus = offHighestBonus - 5;
      offAttacks.push({
        atkValue: formatAtkBonus(bonus),
        dmgValue: offFullDmgVal,
        tooltip: `${bonus}: ${offBreakdown}, ${combo.offPenalty} TWF penalty, -5 Improved TWF (OH 2nd)`,
        rolzAtkRollMessage: `#d20${bonus >= 0 ? '+' : ''}${bonus} #${offWeapon.name} Attack (OH 2nd)`,
        rolzDmgRollMessage: offDmgRoll
      });
    }

    // OH 3rd attack (Greater TWF)
    if (twfData.hasGreaterTWF) {
      const bonus = offHighestBonus - 10;
      offAttacks.push({
        atkValue: formatAtkBonus(bonus),
        dmgValue: offFullDmgVal,
        tooltip: `${bonus}: ${offBreakdown}, ${combo.offPenalty} TWF penalty, -10 Greater TWF (OH 3rd)`,
        rolzAtkRollMessage: `#d20${bonus >= 0 ? '+' : ''}${bonus} #${offWeapon.name} Attack (OH 3rd)`,
        rolzDmgRollMessage: offDmgRoll
      });
    }

    if (!twfOff[combo.offWeaponIndex]) {
      twfOff[combo.offWeaponIndex] = {};
    }
    twfOff[combo.offWeaponIndex][combo.mainWeaponIndex] = {
      attacks: offAttacks,
      summaryString: offAttacks.map(a => a.atkValue).join('/')
    };
  });

  return { twfMain, twfOff };
}
