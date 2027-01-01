import * as fs from 'fs';
import * as path from 'path';
import { CharacterError } from '../../server/character/character';
import {
  GetCharacterRepByDocId,
  GetLevelUpOptions,
  MoveInventoryItem,
  OnLongRest,
  OnMoveAction,
  OnUseAction,
  OnUseNumberAction
} from '../../server/character/character_manipulation';

describe('Azim ("Azimock Silwani") — Human Swashbuckler 3 / Fighter 2 / Dervish 8', () => {
  const SHEETS_DIR = path.join(__dirname, 'test_character_sheets');
  const AZIM_SOURCE = path.join(SHEETS_DIR, 'azim_test.txt');
  const TEMP_DIR = path.join(SHEETS_DIR, 'temp');
  let tempSheetPath: string;

  beforeEach(() => {
    if (!fs.existsSync(TEMP_DIR)) {
      fs.mkdirSync(TEMP_DIR, { recursive: true });
    }
    tempSheetPath = path.join(TEMP_DIR, `temp_azim_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.txt`);
    fs.copyFileSync(AZIM_SOURCE, tempSheetPath);
  });

  afterEach(() => {
    if (fs.existsSync(tempSheetPath)) {
      fs.unlinkSync(tempSheetPath);
    }
  });

  test('1. Parses Azim with exact D&D 3.5e stats (BAB, Saves, Init, Speed, AC, Abilities, Advancement)', () => {
    const rep = GetCharacterRepByDocId(tempSheetPath);
    expect(rep instanceof CharacterError).toBe(false);
    if (rep instanceof CharacterError) return;

    expect(rep.parseSuccess).toBe(true);
    expect(rep.parseErrors).toEqual([]);
    expect(rep.parseWarnings).toEqual([]);
    expect(rep.name).toBe('Azimock Silwani');
    expect(rep.race).toBe('Human');
    expect(rep.classes).toEqual([
      { name: 'Swashbuckler', level: 3 },
      { name: 'Fighter', level: 2 },
      { name: 'Dervish', level: 8 }
    ]);

    // Abilities: Base + non-stacking Enhancement items (Gloves +4 overrides Sword +2 -> Dex 23)
    expect(rep.abilities.Str.score).toBe(12);
    expect(rep.abilities.Str.currentScore).toBe(14);
    expect(rep.abilities.Dex.score).toBe(19);
    expect(rep.abilities.Dex.currentScore).toBe(23);
    expect(rep.abilities.Con.currentScore).toBe(13);
    expect(rep.abilities.Int.currentScore).toBe(18);
    expect(rep.abilities.Wis.currentScore).toBe(15);
    expect(rep.abilities.Cha.currentScore).toBe(8);

    // HP, Init (+6 Dex + 2 Improved Reaction = +8), Speed (30 + 15 Dervish Fast Movement = 45 ft.)
    expect(rep.hp).toEqual({ current: 112, max: 112 });
    expect(rep.initBonus.bonus).toBe(8);
    expect(rep.speed.currentScore).toBe(45);

    // Saves: Fort +10 (8 base +1 Con -1 Plucky +2 Cloak), Ref +16 (7 base +1 Grace +6 Dex +2 Cloak), Will +12 (7 base +2 Wis +1 Plucky +2 Cloak)
    expect(rep.saves.Fort.bonus).toBe(10);
    expect(rep.saves.Ref.bonus).toBe(16);
    expect(rep.saves.Will.bonus).toBe(12);

    // AC in Light Dragon Scale Breastplate (+7 Armor, +4 Max Dex) +2 Dervish +2 Bone Ring = 25, Touch 16, FF 21
    expect(rep.ac.bonus).toBe(25);
    expect(rep.ac.touch.bonus).toBe(18); // 10 + 4 Dex (capped) + 2 Dervish + 2 Deflection = 18
    expect(rep.ac.flatFooted.bonus).toBe(21);

    // Advancement XP (86,950 / 91,000 for Level 14)
    expect(rep.advancement).not.toBeNull();
    expect(rep.advancement?.xp).toBe(86950);
    expect(rep.advancement?.nextLevelXp).toBe(91000);
    expect(rep.advancement?.canLevelUp).toBe(false);

    // Level-Up Options recognize Swashbuckler, Fighter, and Dervish
    const opts = GetLevelUpOptions(tempSheetPath);
    expect(opts instanceof CharacterError).toBe(false);
    if (!(opts instanceof CharacterError)) {
      expect(opts.currentClasses.map(c => c.name)).toEqual(['Swashbuckler', 'Fighter', 'Dervish']);
    }
  });

  test('2. Computes exact Scimitar attacks & TWF full attack (Slashing Blades + Finesse + Insightful Strike + MWM + Reckless)', () => {
    const rep = GetCharacterRepByDocId(tempSheetPath);
    expect(rep instanceof CharacterError).toBe(false);
    if (rep instanceof CharacterError) return;

    const ancestral = rep.weapons.find((w: any) => w.name.includes('Ancestral Great Scimitar'));
    const offScimitar = rep.weapons.find((w: any) => w.name === 'Great Scimitar +1' || (w.name.includes('Great Scimitar +1') && !w.name.includes('Ancestral')));
    expect(ancestral).toBeDefined();
    expect(offScimitar).toBeDefined();

    // Primary attack: +13 BAB +6 Dex +2 Enh +1 WF +2 MWM -1 Reckless = +23; iteratives +23/+18/+13
    expect(ancestral.fullAttack.normal.summaryString).toBe('+23/+18/+13');
    // Damage: +2 Str +2 Enh +2 WS +2 MWM +1 Reckless +4 Int (Insightful Strike) = 1d8 + 13
    expect(ancestral.dmgValue).toBe('1d8 + 13');
    expect(ancestral.critValue).toBe('18-20X2');

    // TWF pair (Ancestral Great Scimitar +2 main, Great Scimitar +1 off-hand):
    // Dervish Slashing Blades treats Great Scimitar as Light -> -2/-2 TWF penalty!
    const mainIdx = rep.weapons.indexOf(ancestral);
    const offIdx = rep.weapons.indexOf(offScimitar);
    expect(rep.twf?.hasTWF).toBe(true);
    expect(rep.twf?.hasImprovedTWF).toBe(true);
    const combo = rep.twf?.combinations.find(c => c.mainWeaponIndex === mainIdx && c.offWeaponIndex === offIdx);
    expect(combo).toBeDefined();
    expect(combo?.mainPenalty).toBe(-2);
    expect(combo?.offPenalty).toBe(-2);
    expect(combo?.mainAttackBonus).toBe(21);
    expect(combo?.offAttackBonus).toBe(20);
    // Main TWF full attack: +21/+16/+11; Off-hand Improved TWF full attack: +20/+15!
    expect(ancestral.fullAttack.twfMain[offIdx].summaryString).toBe('+21/+16/+11');
    expect(offScimitar.fullAttack.twfOff[mainIdx].summaryString).toBe('+20/+15');
  });

  test('3. Exercises Dervish Dance, Desert Wind Dodge, Elaborate Parry, Defending, Burning Blade, armor swap, and Long Rest', () => {
    // 1. Activate Dervish Dance (4/day, 6 rounds -> +4 melee attack & +4 melee damage)
    const afterDance = OnUseAction(tempSheetPath, 'Dervish Dance');
    expect(afterDance instanceof CharacterError).toBe(false);
    if (afterDance instanceof CharacterError) return;
    const danceSword = afterDance.weapons.find((w: any) => w.name.includes('Ancestral Great Scimitar'));
    const offDanceSword = afterDance.weapons.find((w: any) => w.name === 'Great Scimitar +1');
    const danceMainIdx = afterDance.weapons.indexOf(danceSword);
    const danceOffIdx = afterDance.weapons.indexOf(offDanceSword);
    expect(danceSword.fullAttack.normal.summaryString).toBe('+27/+22/+17');
    expect(danceSword.dmgValue).toBe('1d8 + 17');
    expect(danceSword.fullAttack.normal.attacks[0].tooltip).toContain('Dervish Dance');
    expect(danceSword.fullAttack.twfMain[danceOffIdx].summaryString).toBe('+25/+20/+15');
    expect(danceSword.fullAttack.twfMain[danceOffIdx].attacks[0].tooltip).toContain('Dervish Dance');
    expect(offDanceSword.fullAttack.twfOff[danceMainIdx].summaryString).toBe('+24/+19');
    expect(offDanceSword.fullAttack.twfOff[danceMainIdx].attacks[0].tooltip).toContain('Dervish Dance');
    const danceCombo = afterDance.twf?.combinations.find(c => c.mainWeaponIndex === danceMainIdx && c.offWeaponIndex === danceOffIdx);
    expect(danceCombo?.mainAttackString).toContain('Dervish Dance');
    expect(danceCombo?.offAttackString).toContain('Dervish Dance');
    expect(danceCombo?.offDamageString).toContain('Dervish Dance');
    expect(afterDance.actionsMetadata?.['Dervish Dance']?.maxUses).toBe(4);
    expect(afterDance.actionsMetadata?.['Dervish Dance']?.usesRemaining).toBe(3);

    // 2. Move 15 ft. -> Desert Wind Dodge triggers (+1 Dodge AC => 26, +1 fire/melee dmg => 1d8 + 18)
    const afterMove = OnMoveAction(tempSheetPath, 15);
    expect(afterMove instanceof CharacterError).toBe(false);
    if (afterMove instanceof CharacterError) return;
    expect(afterMove.ac.bonus).toBe(26);
    const movedSword = afterMove.weapons.find((w: any) => w.name.includes('Ancestral Great Scimitar'));
    expect(movedSword.dmgValue).toBe('1d8 + 18');

    // 3. Fighting Defensively with Dervish Elaborate Parry (+3 Tumble +4 Elaborate Parry = +7 Dodge AC => 33, -4 Atk)
    const afterFD = OnUseAction(tempSheetPath, 'Fighting Defensively');
    expect(afterFD instanceof CharacterError).toBe(false);
    if (afterFD instanceof CharacterError) return;
    expect(afterFD.ac.bonus).toBe(33);

    // 4. Defending (Scimitar) for 2 -> +2 untyped AC (35) and -2 melee attack
    const afterDefending = OnUseNumberAction(tempSheetPath, 'Defending (Scimitar)', 2);
    expect(afterDefending instanceof CharacterError).toBe(false);
    if (afterDefending instanceof CharacterError) return;
    expect(afterDefending.ac.bonus).toBe(35);

    // 5. Burning Blade & item actions are registered
    expect(afterDefending.actions).toContain('Burning Blade');
    expect(afterDefending.actions).toContain('Fireball (Ancestral Great Scimitar)');
    expect(afterDefending.actions).toContain('Fiery Slash (Ancestral Great Scimitar)');
    expect(afterDefending.actions).toContain('Keen Weapon (Magic Scabbard)');
    expect(afterDefending.actions).toContain('Halfling\'s Lucky Coin');

    // 6. Long Rest clears all combat buffs and restores Dervish Dance daily pool
    const afterRest = OnLongRest(tempSheetPath);
    expect(afterRest instanceof CharacterError).toBe(false);
    if (afterRest instanceof CharacterError) return;
    expect(afterRest.ac.bonus).toBe(25);
    expect(afterRest.actionsMetadata?.['Dervish Dance']?.usesRemaining).toBe(4);

    // 7. Swapping Dragon Scale Breastplate -> Studded Leather +1 via MoveInventoryItem
    MoveInventoryItem(tempSheetPath, 'Dragon Scale Breastplate', 'Battle Gear', 'Possessions');
    const afterSwap = MoveInventoryItem(tempSheetPath, 'Studded Leather +1', 'Possessions', 'Battle Gear');
    expect(afterSwap instanceof CharacterError).toBe(false);
    if (afterSwap instanceof CharacterError) return;
    // 10 + 4 (Studded Leather +1) + 5 (Dex capped at +5) + 2 (Dervish) + 2 (Bone Ring +2) = 23
    expect(afterSwap.ac.bonus).toBe(23);
    expect(afterSwap.speed.currentScore).toBe(45);
  });
});
