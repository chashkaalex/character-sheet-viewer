import { EffectData, MutatingEffectData } from '../../state/effects';
import { SPELLCASTING_HOOKS } from '../../hooks/spellcasting_hooks';
import { ICharacter } from '../../icharacter';

/**
 * @type {Object.<string, EffectData[]>}
 */
export const FlawsEffects: Record<string, EffectData[]> = {
    // Grudge Keeper: The actual effects (-2 penalty) are defined under the 'Keeping Grudge' status in _general_effects.js.
    // The flaw itself no longer applies conditional effects directly to avoid creating untrained skills.

    'Aggressive': [
        { status: 'Aggressive', property: 'InitiativeBonus', modifierType: 'Generic', value: 2 },
        { status: 'Aggressive', property: 'ac', modifierType: 'Generic', value: -1 }
    ],
    'Grudge Keeper': [
        {
            status: 'Keeping Grudge',
            description: 'When hit, "keeping grudge" status is applied',
            callback: (character) => {
                character.manipulationCallbacks.UpdateHp.push((char, amount, actionType, helpers) => {
                    const alreadyKeepingGrudge = char.HasStatus('Keeping Grudge');
                    if (actionType === 'inflict' && !alreadyKeepingGrudge) {
                        helpers.addStatus('Keeping Grudge', -1);
                    }
                });
            }
        }
    ],
    'Lightweight': [
        { status: 'Lightweight', property: 'Special', description: 'No attack bonus for Charge' },
        { status: 'Lightweight', property: 'Special', description: '-4 to resist Bull-rush, Grapple, Overrun, or Trip' },
        { status: 'Lightweight', property: 'Bull rush (Defense)', modifierType: 'Generic', value: -4 },
        { status: 'Lightweight', property: 'Grapple (Defense)', modifierType: 'Generic', value: -4 },
        { status: 'Lightweight', property: 'Overrun (Defense)', modifierType: 'Generic', value: -4 },
        { status: 'Lightweight', property: 'Trip (Defense)', modifierType: 'Generic', value: -4 },
        { status: 'Lightweight', property: 'Special', description: 'Half base weight' }
    ],
    'Can not harm Fey creatures unprovoked': [
        { status: 'Can not harm Fey creatures unprovoked', property: 'Special', description: 'Can not harm Fey creatures unprovoked' }
    ],
    'Loudmouth': [
        { status: 'Loudmouth', property: 'Diplomacy', modifierType: 'Generic', value: -4 },
        { status: 'Loudmouth', property: 'Move Silently', modifierType: 'Generic', value: -4 }
    ],
    'Stout': [
        { status: 'Stout', property: 'Bull rush (Defense)', modifierType: 'Generic', value: 2 },
        { status: 'Stout', property: 'Overrun (Defense)', modifierType: 'Generic', value: 2 },
        { status: 'Stout', property: 'Escape Artist', modifierType: 'Generic', value: -1 }
    ],
    'Focused': [
        { status: 'Focused', property: 'Concentration', modifierType: 'Generic', value: 1 },
        { status: 'Focused', property: 'Spot', modifierType: 'Generic', value: -1 }
    ],
    'Quick': [
        { status: 'Quick', property: 'speed', modifierType: 'Generic', value: 10 },
        { status: 'Quick', property: 'Special', description: '+10 ft. to base land speed; -1 hp per level (subtracted from max HP).' }
    ],
    'No Time For Book Learning': [
        { status: 'No Time For Book Learning', property: 'Special', description: 'Illiterate: You cannot read or write any language unless you spend 2 skill points to gain literacy.' }
    ],
    'Shaky': [
        { status: 'Shaky', property: 'Special', description: 'You take a -2 penalty on ranged attack rolls.' },
        { status: 'Shaky', property: 'rangedAttackBonus', modifierType: 'Generic', value: -2 }
    ],
    'Plucky': [
        { status: 'Plucky', property: 'Will', modifierType: 'Generic', value: 1 },
        { status: 'Plucky', property: 'Fort', modifierType: 'Generic', value: -1 }
    ],
    'Reckless': [
        { status: 'Reckless', property: 'meleeAttackBonus', modifierType: 'Generic', value: -1 },
        { status: 'Reckless', property: 'meleeDamageBonus', modifierType: 'Generic', value: 1 }
    ],
    'Hot-blooded': [
        { status: 'Hot-blooded', property: 'Special', description: '+2 damage taken from cold effects; automatically fail Fortitude saves against environmental cold.' }
    ],
    'Ancestral Codex': [
        { status: 'Ancestral Codex', property: 'Special', description: 'Ancestral weapon vow (-3 HP, -3 skill points ancestral weapon fee).' }
    ],
    'Noncombatant': [
        {
            status: 'Noncombatant',
            property: 'meleeAttackBonus',
            modifierType: 'Generic',
            value: -2,
            description: 'You take a -2 penalty on all melee attack rolls (Unearthed Arcana, p. 91).'
        }
    ],
    'Passionate': [
        { status: 'Passionate', property: 'Fort', modifierType: 'Generic', value: 1 },
        { status: 'Passionate', property: 'Will', modifierType: 'Generic', value: -1 }
    ],
    'Banned Schools': [
        {
            status: 'Banned Schools',
            description: 'Prohibited wizard spell schools.',
            callback: (character: ICharacter, args: Record<string, unknown>) => {
                const rawLine = (args['rawLine'] as string) || '';
                const parenMatch = rawLine.match(/\(([^)]+)\)/);
                if (parenMatch) {
                    const schools = parenMatch[1]
                        .split(/[,;]+/)
                        .map(s => s.trim())
                        .filter(Boolean)
                        .map(s => (/^enhancement$/i.test(s) ? 'Enchantment' : s));
                    if (schools.length > 0) {
                        character.hooks.acquire(SPELLCASTING_HOOKS).bookCasterFacet('Wizard', 'bannedSchools', schools);
                    }
                }
            }
        } as MutatingEffectData
    ]
};
