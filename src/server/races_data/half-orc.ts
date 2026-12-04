import { CreatureSize } from '../character/property';
import { Sizes } from '../character/constants';
import { RacesData } from './races_general_data';
import { RaceData } from './race_types';

export const HalfOrc: RaceData = {
    size: new CreatureSize(Sizes['Medium']),
    speed: 30,
    effects: [
        { property: 'Special', description: 'Darkvision: Half-orcs (and orcs) can see in the dark up to 60 feet.' },
        { property: 'Special', description: 'Orc Blood: For all effects related to race, a half-orc is considered an orc.' }
    ]
};

RacesData.set('Half-Orc', HalfOrc);
