import { EffectData } from '../../state/effects';
import { ICharacter } from '@server/character/icharacter';
import { ActionsData, registerActions } from '../../actions/actions_effects';
import { GetEffects } from '../../general_effects';
import { Weapon, WEAPON_HOOKS } from '../weapons/weapons';

function isBowWeapon(weapon: Weapon): boolean {
  const target = (weapon.baseName || weapon.name).toLowerCase();
  return !target.includes('crossbow') && /\bbow\b|longbow|shortbow/.test(target);
}

export interface ParametricWondrousItemRule {
  /** Base strings from which the parametric item matcher is constructed */
  baseStrings: string[];
  /** Allows prefix qualifiers before the base string (e.g. "Dragoncraft bracers of armor +2", "Ivory Ring of Deflection +1") */
  allowPrefix?: boolean;
  /** Optional fallback bonus when the item name omits "+N" (e.g. "Periapt of Wisdom (+4 Wis)", "Amulet of Mighty Fists") */
  defaultBonus?: number;
  /** Complement builder that produces EffectData[] for the resolved item name and numeric bonus */
  buildEffects: (itemName: string, bonus: number) => EffectData[];
}

/**
 * Base strings and complement builders for standard D&D 3.5 parametric wondrous items and rings.
 */
export const ParametricWondrousItemRules: ParametricWondrousItemRule[] = [
  {
    baseStrings: ['Belt of Giant Strength'],
    defaultBonus: 2,
    buildEffects: (status, value) => [
      { status, property: 'Str', modifierType: 'Enhancement', value }
    ]
  },
  {
    baseStrings: ['Gloves of Dexterity'],
    defaultBonus: 2,
    buildEffects: (status, value) => [
      { status, property: 'Dex', modifierType: 'Enhancement', value }
    ]
  },
  {
    baseStrings: ['Amulet of Health', 'Bracers of Health'],
    defaultBonus: 2,
    buildEffects: (status, value) => [
      { status, property: 'Con', modifierType: 'Enhancement', value }
    ]
  },
  {
    baseStrings: ['Headband of Intellect'],
    defaultBonus: 2,
    buildEffects: (status, value) => [
      { status, property: 'Int', modifierType: 'Enhancement', value }
    ]
  },
  {
    baseStrings: ['Periapt of Wisdom'],
    defaultBonus: 4,
    buildEffects: (status, value) => [
      { status, property: 'Wis', modifierType: 'Enhancement', value }
    ]
  },
  {
    baseStrings: ['Cloak of Charisma'],
    buildEffects: (status, value) => [
      { status, property: 'Cha', modifierType: 'Enhancement', value }
    ]
  },
  {
    baseStrings: ['Cloak of Resistance', 'Vest of Resistance', 'Robe of Greater Resistance'],
    defaultBonus: 1,
    buildEffects: (status, value) => [
      { status, property: 'Fort', modifierType: 'Resistance', value },
      { status, property: 'Ref', modifierType: 'Resistance', value },
      { status, property: 'Will', modifierType: 'Resistance', value }
    ]
  },
  {
    baseStrings: ['Ring of Protection', 'Ring of Deflection', 'Bone Ring'],
    allowPrefix: true,
    buildEffects: (status, value) => [
      { status, property: 'ac', modifierType: 'Deflection', value }
    ]
  },
  {
    baseStrings: ['Amulet of Natural Armor'],
    buildEffects: (status, value) => [
      { status, property: 'ac', modifierType: 'Natural Armor', value }
    ]
  },
  {
    baseStrings: ['Bracers of Armor'],
    allowPrefix: true,
    buildEffects: (status, value) => [
      { status, property: 'ac', modifierType: 'Armor', value }
    ]
  },
  {
    baseStrings: ['Amulet of Mighty Fists'],
    defaultBonus: 1,
    buildEffects: (status, value) => [
      {
        status,
        callback: (character: ICharacter) => {
          const weaponHooks = character.hooks.acquire(WEAPON_HOOKS);
          weaponHooks.bookAttackBonus('Unarmed', {
            status,
            modifierType: 'Enhancement',
            value
          });
          weaponHooks.bookDamageBonus('Unarmed', {
            status,
            modifierType: 'Enhancement',
            value
          });
        }
      }
    ]
  }
];

/**
 * Standard non-parametric D&D 3.5 wondrous items, rings, and outfits.
 */
export const StandardWondrousItems: Record<string, EffectData[]> = {
  'Ring of Storing': [
    {
      status: 'Ring of Storing',
      callback: (character: ICharacter) => {
        const ringItem = character.battleGear.find(i => i.name === 'Ring of Storing');
        const ringLine = ringItem?.line || character.sectionLines['Battle Gear']?.find(l => l.includes('Ring of Storing'));
        if (!ringLine) return;
        const match = ringLine.match(/\[(?:(\d+)x\s*)?([^\]]+)\]/);
        if (match) {
          const spellName = match[2].trim();
          const actionName = `Cast ${spellName}`;
          if (!ActionsData[actionName]) {
            ActionsData[actionName] = {
              statusName: spellName,
              category: 'item',
              calculateDuration: () => 10
            };
          }
          if (!character.actions.includes(actionName)) {
            character.actions.push(actionName);
          }
        }
      }
    }
  ],

  'Boots of Agile Leaping': [
    { status: 'Boots of Agile Leaping', property: 'Jump', modifierType: 'Generic', value: 5 }
  ],

  'Boots of Landing': [
    { status: 'Boots of Landing', property: 'Special', description: 'Slow Fall 20 ft.' },
    { status: 'Boots of Landing', property: 'Special', description: 'Feather Fall 1/day' },
    { status: 'Boots of Landing', property: 'Special', description: 'Cloud Step 3/day' }
  ],

  'Minor Circlet of Blasting': [
    { status: 'Minor Circlet of Blasting', property: 'Special', description: '1/day: Searing Light (3d8 damage, CL 6).' }
  ],

  'Brooch of Shielding': [
    {
      status: 'Brooch of Shielding',
      property: 'Special',
      description: 'absorbs up to 101 points of damage from magic missile spells or spell-like abilities before melting and becoming useless'
    }
  ],

  'Explorer\'s Outfit Masterwork': [],

  'Elven Cloak': [
    { status: 'Elven Cloak', property: 'Hide', modifierType: 'Competence', value: 5 }
  ],

  'Pink Rhomboid Ioun Stone': [
    { status: 'Pink Rhomboid Ioun Stone', property: 'Con', modifierType: 'Enhancement', value: 2 }
  ],

  'Pink Ioun Stone': [
    { status: 'Pink Ioun Stone', property: 'Con', modifierType: 'Enhancement', value: 2 }
  ],

  'Ring of Chameleon Power': [
    {
      status: 'Ring of Chameleon Power',
      property: 'Special',
      description: 'As a free action, the wearer of this ring can gain the ability to magically blend in with the surroundings. This provides a +10 competence bonus on her Hide checks. '
    },
    {
      status: 'Ring of Chameleon Power',
      property: 'Special',
      description: 'As a standard action, she can also command the ring to utilize the spell disguise self as often as she wants.'
    },
    {
      status: 'Ring of Chameleon Power',
      callback: (character: ICharacter) => {
        if (!character.actions.includes('Chameleon Power (Hide +10)')) {
          character.actions.push('Chameleon Power (Hide +10)');
        }
        if (!character.actions.includes('Chameleon Power (Disguise Self)')) {
          character.actions.push('Chameleon Power (Disguise Self)');
        }
      }
    }
  ],

  'Bracers of Archery, Greater': [
    {
      status: 'Bracers of Archery, Greater',
      description: 'Grants bow proficiency (or +2 competence bonus on attack rolls and +1 competence bonus on damage rolls with bows if already proficient; DMG p. 250).',
      callback: (character: ICharacter) => {
        const weaponHooks = character.hooks.acquire(WEAPON_HOOKS);
        weaponHooks.bookAttackBonus(isBowWeapon, {
          status: 'Bracers of Archery, Greater',
          modifierType: 'Competence',
          value: 2
        });
        weaponHooks.bookDamageBonus(isBowWeapon, {
          status: 'Bracers of Archery, Greater',
          modifierType: 'Competence',
          value: 1
        });
      }
    }
  ],

  'Bracers of Archery Greater': [
    {
      status: 'Bracers of Archery, Greater',
      description: 'Grants bow proficiency (or +2 competence bonus on attack rolls and +1 competence bonus on damage rolls with bows if already proficient; DMG p. 250).',
      callback: (character: ICharacter) => {
        const weaponHooks = character.hooks.acquire(WEAPON_HOOKS);
        weaponHooks.bookAttackBonus(isBowWeapon, {
          status: 'Bracers of Archery, Greater',
          modifierType: 'Competence',
          value: 2
        });
        weaponHooks.bookDamageBonus(isBowWeapon, {
          status: 'Bracers of Archery, Greater',
          modifierType: 'Competence',
          value: 1
        });
      }
    }
  ],

  'Bracers of Archery, Lesser': [
    {
      status: 'Bracers of Archery, Lesser',
      description: 'Grants bow proficiency (or +1 competence bonus on attack rolls with bows if already proficient; DMG p. 250).',
      callback: (character: ICharacter) => {
        character.hooks.acquire(WEAPON_HOOKS).bookAttackBonus(isBowWeapon, {
          status: 'Bracers of Archery, Lesser',
          modifierType: 'Competence',
          value: 1
        });
      }
    }
  ],

  'Boots of Long Stepping': [
    {
      status: 'Boots of Long Stepping',
      description: '3/day: increase the distance of a teleportation effect (such as Abrupt Jaunt or Dimension Door) by +10 feet.',
      callback: (character: ICharacter) => {
        if (!character.actions.includes('Boots of Long Stepping')) {
          character.actions.push('Boots of Long Stepping');
        }
      }
    }
  ],

  'Pearl of Power': [
    {
      status: 'Pearl of Power',
      description: '1/day (standard action): recall one spell you have already cast today (DMG p. 263).',
      callback: (character: ICharacter) => {
        if (!character.actions.includes('Pearl of Power')) {
          character.actions.push('Pearl of Power');
        }
      }
    }
  ],

  'Magic Pearl of Power': [
    {
      status: 'Pearl of Power',
      description: '1/day (standard action): recall one spell you have already cast today (DMG p. 263).',
      callback: (character: ICharacter) => {
        if (!character.actions.includes('Pearl of Power')) {
          character.actions.push('Pearl of Power');
        }
      }
    }
  ],

  'Quiver of Ehlonna': [
    {
      status: 'Quiver of Ehlonna',
      description: 'Extradimensional quiver holding up to 60 arrows, 18 javelins, and 6 bows/staves/spears (DMG p. 265).'
    }
  ]
};

registerActions({
  'Boots of Long Stepping': {
    statusName: 'Boots of Long Stepping',
    category: 'item',
    actionType: 'free',
    maxDailyUsesResolver: () => 3,
    calculateDuration: () => 0,
    effects: [
      {
        status: 'Boots of Long Stepping',
        description: 'Increase the distance of your next teleportation effect by +10 feet.'
      }
    ]
  },
  'Pearl of Power': {
    statusName: 'Pearl of Power',
    category: 'item',
    actionType: 'standard',
    maxDailyUsesResolver: () => 1,
    calculateDuration: () => 0,
    effects: [
      {
        status: 'Pearl of Power',
        description: 'Recall one prepared spell you have already cast today (DMG p. 263).'
      }
    ]
  }
});

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Complement parser that resolves standard wondrous items (both static and parametric +N items
 * constructed from their base strings).
 */
export function ResolveStandardWondrousItemEffects(itemName: string, description: string = ''): EffectData[] | null {
  const trimmedName = itemName.trim();

  // 1. Check static standard wondrous items first (exact or case-insensitive match)
  const exactStatic = GetEffects(StandardWondrousItems, trimmedName);
  if (exactStatic) {
    return exactStatic;
  }
  const lowerName = trimmedName.toLowerCase();
  for (const key of Object.keys(StandardWondrousItems)) {
    if (key.toLowerCase() === lowerName) {
      return StandardWondrousItems[key].map(e => ({ ...e, status: trimmedName }));
    }
  }

  // 2. Check parametric wondrous item rules constructed from base strings
  for (const rule of ParametricWondrousItemRules) {
    for (const baseStr of rule.baseStrings) {
      const escapedBase = escapeRegExp(baseStr);
      const prefixPattern = rule.allowPrefix ? '^(?:.+\\s+)?' : '^';
      const bonusRegex = new RegExp(`${prefixPattern}${escapedBase}\\s+\\+(\\d+)$`, 'i');
      const match = trimmedName.match(bonusRegex);
      if (match) {
        const bonus = parseInt(match[1], 10);
        return rule.buildEffects(trimmedName, bonus);
      }

      // Check bare base string when defaultBonus is configured (e.g. "Periapt of Wisdom (+4 Wis)", "Amulet of Mighty Fists")
      if (rule.defaultBonus !== undefined) {
        const bareRegex = new RegExp(`${prefixPattern}${escapedBase}$`, 'i');
        if (bareRegex.test(trimmedName)) {
          const descBonusMatch = description.match(/\+(\d+)/);
          const bonus = descBonusMatch ? parseInt(descBonusMatch[1], 10) : rule.defaultBonus;
          return rule.buildEffects(trimmedName, bonus);
        }
      }
    }
  }

  return null;
}
