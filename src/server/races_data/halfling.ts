import { CreatureSize } from '../character/property';
import { Sizes } from '../character/constants';
import { RacesData } from './races_general_data';
import { RaceData } from './race_types';

export const Halfling: RaceData = {
    size: new CreatureSize(Sizes['Small']),
    speed: 20,
    effects: [
        { property: 'Fort', modifierType: 'Racial', value: 1 },
        { property: 'Ref', modifierType: 'Racial', value: 1 },
        { property: 'Will', modifierType: 'Racial', value: 1 },
        { property: 'Climb', modifierType: 'Racial', value: 2 },
        { property: 'Jump', modifierType: 'Racial', value: 2 },
        { property: 'Move Silently', modifierType: 'Racial', value: 2 },
        { property: 'Listen', modifierType: 'Racial', value: 2 },
        { property: 'Special', description: '+2 morale bonus on saving throws against fear (stacks with the halfling\'s +1 racial bonus on saving throws in general).' },
        { property: 'Special', description: '+1 racial bonus on attack rolls with thrown weapons and slings.' }
    ]
};

RacesData.set('Halfling', Halfling);
