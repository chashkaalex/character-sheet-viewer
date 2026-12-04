import { CreatureSize } from '../character/property';
import { Sizes } from '../character/constants';
import { RacesData } from './races_general_data';
import { RaceData } from './race_types';
import { ICharacter } from '../character/icharacter';
import { StaticPropertyEffect } from '../character/state/effects';

export const Gnome: RaceData = {
    size: new CreatureSize(Sizes['Small']),
    speed: 20,
    effects: [
        { property: 'Special', description: 'Low-Light Vision: A gnome can see twice as far as a human in starlight, moonlight, torchlight, and similar conditions of poor illumination.' },
        { property: 'Special', description: 'Weapon Familiarity: Gnomes may treat gnome hooked hammers as martial weapons rather than exotic weapons.' },
        { property: 'Special', description: '+2 racial bonus on saving throws against illusions.' },
        {
            description: '+1 to the Difficulty Class for all saving throws against illusion spells cast by gnomes (stacks with Spell Focus).',
            callback: (character: ICharacter) => {
                const propName = 'spellFocus (Illusion)';
                const prop = character.GetModifiableProperty(propName);
                if (!character.HasPropertyInitialized(propName)) {
                    character.registerProperty(propName, prop);
                }
                prop.applyEffect(new StaticPropertyEffect({
                    status: 'Gnome',
                    property: propName,
                    modifierType: 'Racial',
                    value: 1
                }));
            }
        },
        { property: 'Special', description: '+1 racial bonus on attack rolls against kobolds and goblinoids (including goblins, hobgoblins, and bugbears).' },
        { property: 'Special', description: '+4 dodge bonus to Armor Class against monsters of the giant type.' },
        { property: 'Listen', modifierType: 'Racial', value: 2 },
        {
            property: 'Skills',
            description: '+2 racial bonus on Craft (alchemy) checks.',
            callback: (character: ICharacter) => {
                character.skills.forEach((skill: any) => {
                    if (/^craft\s*\(\s*alchemy\s*\)$/i.test(skill.name)) {
                        skill.applyEffect(new StaticPropertyEffect({
                            status: 'Gnome',
                            property: skill.name,
                            modifierType: 'Racial',
                            value: 2
                        }));
                    }
                });
            }
        },
        { property: 'Special', description: 'Spell-Like Abilities: 1/day - speak with animals (burrowing mammal only, duration 1 minute). A gnome with a Charisma score of at least 10 also has: 1/day - dancing lights, ghost sound, prestidigitation (CL 1st).' }
    ]
};

RacesData.set('Gnome', Gnome);
