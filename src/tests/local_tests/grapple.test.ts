import { Character } from '../../server/character/character';
import { GetCharacterByDocId } from '../../server/character/character_manipulation';
import { OpposedSpecialAttack, SpecialAttackBonus } from '../../server/character/property';
import * as path from 'path';

describe('Grapple Bonus Calculations', () => {
    const THRORS_TEST_FILE = path.join(__dirname, 'test_character_sheets', 'thror_test.txt');
    const DEIN_TEST_FILE = path.join(__dirname, 'test_character_sheets', 'dein_test.txt');
    const MORTY_TEST_FILE = path.join(__dirname, 'test_character_sheets', 'morty_test.txt');

    it('should calculate Thror grapple bonus correctly', () => {
        const char = GetCharacterByDocId(THRORS_TEST_FILE) as Character;
        expect(char.parseSuccess).toBe(true);
        // BAB (9) + Str (3) + Size (0) = 12
        expect(char.specialAttacks['Grapple']).toBeDefined();
        expect((char.specialAttacks['Grapple'] as SpecialAttackBonus).bonus).toBe(12);
    });

    it('should calculate Dein grapple offense and defense bonuses correctly (Improved Grapple both, Shield Ward defense-only, Tower Shield penalty)', () => {
        const char = GetCharacterByDocId(DEIN_TEST_FILE) as Character;
        expect(char.parseSuccess).toBe(true);
        const grapple = char.specialAttacks['Grapple'] as OpposedSpecialAttack;
        expect(grapple).toBeDefined();
        // Offense: BAB (9 - 2 Tower Shield = 7) + Str (6) + Size (0) + Improved Grapple (4) = 17
        expect(grapple.bonus).toBe(17);
        // Defense: Offense (17) + Shield Ward (+1 from Shield Specialization + Tower Shield bonus if equipped)
        expect(grapple.defenseBonus).toBeGreaterThanOrEqual(18);
    });

    it('should calculate Morty grapple bonus correctly', () => {
        const char = GetCharacterByDocId(MORTY_TEST_FILE) as Character;
        expect(char.parseSuccess).toBe(true);
        // BAB (7) + Str (1) + Size (0) = 8
        expect(char.specialAttacks['Grapple']).toBeDefined();
        expect((char.specialAttacks['Grapple'] as SpecialAttackBonus).bonus).toBe(8);
    });
});
