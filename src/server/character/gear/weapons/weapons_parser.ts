import { ICharacter } from '@server/character/icharacter';
import { IsAWeapon, UnarmedWeapon, CreateWeaponFromItem } from './weapons';
import { Item } from '@server/character/gear/items/items';

const convertedItemsByCharacter = new WeakMap<object, WeakSet<Item>>();
const weaponsStepBookedCharacters = new WeakSet<object>();

export function attachBattleGearWeapons(character: ICharacter): void {
    let seen = convertedItemsByCharacter.get(character as object);
    if (!seen) {
        seen = new WeakSet<Item>();
        convertedItemsByCharacter.set(character as object, seen);
    }

    (character.battleGear || []).forEach((item: Item) => {
        if (seen!.has(item)) return;
        if (IsAWeapon(item.name)) {
            seen!.add(item);
            if (item.name.toLowerCase().includes('unarmed')) return;
            const weapon = CreateWeaponFromItem(item, character);
            if (weapon) {
                character.weapons.push(weapon);
            }
        }
    });
}

export function isWeaponsStepBooked(character: ICharacter): boolean {
    return weaponsStepBookedCharacters.has(character as object);
}

/**
 * Parses weapons from the character document and item list.
 * @param character The character object to populate.
 */
export function ParseWeapons(character: ICharacter): void {
    weaponsStepBookedCharacters.add(character as object);

    // 1. Always add Unarmed default weapon (once)
    if (!character.weapons.some(w => w.baseName === 'Unarmed' && w.name === 'Unarmed')) {
        const unarmed = new UnarmedWeapon('Unarmed', character);
        if (unarmed) {
            character.weapons.push(unarmed);
        }
    }

    // 2. Identify and add weapons from items already in Battle Gear
    attachBattleGearWeapons(character);

    if (character.weapons.length === 0) {
        character.parseWarnings.push('No weapons found');
    }

    // Register 'Weapons' property as initialized, which triggers any pending weapon effects
    character.registerProperty('Weapons', {} as any);

    // 4. Only eagerly compute weapon stats outside BOOKING (during BOOKING, WEAPON_HOOKS resolves leaves-to-root)
    if (!character.hooks || character.hooks.phase !== 'BOOKING') {
        character.weapons.forEach(weapon => {
            weapon.calculateWeaponStats(character);
            weapon.calculateBonuses(character);
        });
    }
}
