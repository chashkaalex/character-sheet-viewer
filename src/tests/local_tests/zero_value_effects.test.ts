import {
    CreatureSize,
    ModifiableProperty,
    SpecialAttackBonus,
    TouchAttackBonus,
    WeaponAttackBonus
} from '../../server/character/property';
import { Sizes } from '../../server/character/constants';
import { Ability } from '../../server/character/properties/abilities/ability';
import { ArmorClass } from '../../server/character/properties/armorClass';

describe('ModifiableProperty EffectsString & Zero-Value Tooltip Suppression', () => {
    test('should omit +0 effects from EffectsString', () => {
        const property = new ModifiableProperty(10);
        const effect: any = {
            property: 'test',
            value: 0,
            modifierType: 'Generic',
            status: 'ZeroEffect'
        };
        property.applyEffect(effect);

        expect(property.EffectsString).not.toContain('+0 (ZeroEffect)');
        expect(property.EffectsString).toBe('');
    });

    test('omits +0 size modifier and +0 ability modifiers from AC, weapon, touch, and special attack strings', () => {
        const medium = new CreatureSize(Sizes['Medium']);
        const small = new CreatureSize(Sizes['Small']);
        const strZero = new Ability(10, 'Str');
        const dexPlus2 = new Ability(14, 'Dex');
        const bab = new ModifiableProperty(4, 'bab');

        expect(medium.string).toBe('');
        expect(medium.bonusString).toBe('');
        expect(small.string).toContain('+1');

        const ac = new ArmorClass([dexPlus2, strZero], medium);
        expect(ac.string).not.toContain('+0');
        expect(ac.string).not.toContain('size modifier');
        expect(ac.touchString).not.toContain('size modifier');
        expect(ac.flatFootedString).not.toContain('size modifier');

        const weaponAtk = new WeaponAttackBonus(bab, strZero, medium);
        expect(weaponAtk.string).not.toContain('+0');
        expect(weaponAtk.string).not.toContain('size modifier');

        const touchAtk = new TouchAttackBonus('Melee Touch', bab, strZero, medium, new ModifiableProperty(0), new ModifiableProperty(0));
        expect(touchAtk.string).not.toContain('+0');
        expect(touchAtk.string).not.toContain('size modifier');

        const trip = new SpecialAttackBonus(dexPlus2, medium, 'Trip (Defense)');
        expect(trip.string).not.toContain('+0');
        expect(trip.string).not.toContain('size bonus');
        expect(trip.string).not.toContain(', ,');
    });
});
