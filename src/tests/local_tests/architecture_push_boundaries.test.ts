import * as fs from 'fs';
import * as path from 'path';
import { Character } from '../../server/character/character';
import { getCharacterRep } from '../../server/character/character_rep';
import { ModifiableProperty, setPropertyRegistry } from '../../server/character/property';
import {
  DependencyCycleError,
  PrematureResolutionReadError,
  HookRegistry
} from '../../server/character/hooks/hook_registry';
import { DynamicPropertyEffect, EffectFactory } from '../../server/character/state/effects';
import { WEAPON_HOOKS } from '../../server/character/gear/weapons/weapons';

function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '');
}

function deterministicShuffle<T>(items: readonly T[], seed: number): T[] {
  const arr = [...items];
  let s = seed >>> 0;
  for (let i = arr.length - 1; i > 0; i--) {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    const j = s % (i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

describe('Architecture Guardrails: Encapsulated HookRegistry & Leaves-to-Root DAG Resolution', () => {
  const SERVER_CHAR_DIR = path.resolve(__dirname, '../../server/character');

  const CORE_ENGINE_FILES = [
    'hooks/hook_registry.ts',
    'property.ts',
    'character_manipulation.ts',
    'character_rep.ts',
    'level_up.ts',
    'line_mutations.ts',
    'gdocs_adapter.ts',
    'hooks/spellcasting_hooks.ts',
    'properties/armorClass.ts',
    'properties/encumbrance.ts',
    'properties/saves.ts',
    'properties/skills.ts',
    'gear/weapons/weapons.ts',
    'gear/weapons/twf.ts',
    'gear/weapons/full_attack.ts',
    'gear/items/items.ts',
    'actions/actions_effects.ts'
  ];

  test('1. Static Boundary Check: Core domain & engine files never pull concrete Class, Race, Feat, or Flaw identities', () => {
    const bannedPatterns: Array<{ label: string; regex: RegExp }> = [
      { label: 'GetClassLevel(...)', regex: /\bGetClassLevel\s*\(/ },
      { label: 'HasClass(...)', regex: /\bHasClass\s*\(/ },
      { label: 'HasFeat(...) / hasFeat(...)', regex: /\b[Hh]asFeat\s*\(/ },
      { label: 'HasFlaw(...)', regex: /\bHasFlaw\s*\(/ },
      { label: '.race === / !==', regex: /\.race\s*[!=]==/ },
      {
        label: 'Hardcoded class/race/feat rule pull',
        regex: /['"](?:Dervish|Swashbuckler|Sacred Fist|Dwarven Defender|Unseen Seer|BardicSpecial|Diehard|Weapon Finesse|Rapid Shot|Superior Unarmed Strike|Improved Natural Attack|Nymph's Kiss|Shield Specialization|Heavy Armor Optimization)['"]/
      }
    ];

    const violations: string[] = [];

    for (const relPath of CORE_ENGINE_FILES) {
      const fullPath = path.join(SERVER_CHAR_DIR, relPath);
      const code = stripComments(fs.readFileSync(fullPath, 'utf8'));
      for (const { label, regex } of bannedPatterns) {
        const match = code.match(regex);
        if (match) {
          violations.push(`${relPath}: matched banned pull pattern [${label}] -> "${match[0]}"`);
        }
      }
    }

    // Character & ICharacter must stay strictly encapsulated: only `hooks: HookRegistry`, zero `book*Rule` methods
    for (const charRelPath of ['character.ts', 'icharacter.ts']) {
      const code = stripComments(fs.readFileSync(path.join(SERVER_CHAR_DIR, charRelPath), 'utf8'));
      const leakMatch = code.match(/\b(?:book[A-Z]\w*Rule\w*|weaponRules|twfRules|armorRules|movementRules|lifecycleRules|spellcastingRules)\b/);
      if (leakMatch) {
        violations.push(`${charRelPath}: leaked subsystem-specific rule API "${leakMatch[0]}" directly onto Character`);
      }
    }

    expect(violations).toEqual([]);
  });

  test('2. Parse-Order Permutation Proof: Canonical, reversed, and 5 shuffled booking step orders produce identical CharacterRep across Thror, Bess, Morty, Dein, Azim, and Nerixina', () => {
    const sheetsDir = path.join(__dirname, 'test_character_sheets');
    const sheetFiles = [
      'thror_test.txt',
      'bess_test.txt',
      'morty_test.txt',
      'dein_test.txt',
      'azim_test.txt',
      'nerixina_test.txt'
    ];

    const seeds = [42, 1337, 2026, 9001, 314159];

    for (const fileName of sheetFiles) {
      const filePath = path.join(sheetsDir, fileName);
      const rawLines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);

      const canonicalChar = new Character(rawLines, fileName);
      const stepNames = canonicalChar.getBookingSteps().map(s => s.name);
      canonicalChar.ParseCharacter();
      expect(canonicalChar.parseSuccess).toBe(true);
      const canonicalRep = getCharacterRep(canonicalChar);

      // Verify Azim's dual-role Ancestral Great Scimitar +2 specifically:
      // provides +2 Enhancement to Dex (superseded by Gloves +4 -> 23, +6 mod) AND consumes Dex (+6), Insightful Strike (+4), Slashing Blades (light TWF -2/-2)
      if (fileName === 'azim_test.txt') {
        expect(canonicalRep.abilities.Dex.currentScore).toBe(23);
        const ancestral = canonicalRep.weapons.find((w: any) => w.name.includes('Ancestral Great Scimitar'));
        expect(ancestral).toBeDefined();
        expect(ancestral.attackBonus.bonus).toBe(23);
        expect(ancestral.damageBonus.bonus).toBe(13);
      }

      const permutationsToTest: Array<{ label: string; order: string[] }> = [
        { label: 'reversed', order: [...stepNames].reverse() },
        ...seeds.map(seed => ({
          label: `shuffle(seed=${seed})`,
          order: deterministicShuffle(stepNames, seed)
        }))
      ];

      for (const perm of permutationsToTest) {
        const permChar = new Character(rawLines, fileName);
        permChar.ParseCharacter(perm.order);
        expect(permChar.parseSuccess).toBe(true);
        const permRep = getCharacterRep(permChar);
        expect(permRep).toEqual(canonicalRep);
      }
    }
  });

  test('3. Phase Guards & Cycle Detector: Forbids premature computed reads during BOOKING, mid-resolution bookings, and circular valueResolvers', () => {
    const registry = new HookRegistry();
    const mockRegistryHost = {
      hooks: registry,
      registerProperty: () => {},
      registerItem: () => {},
      addGearEffect: () => {}
    };

    setPropertyRegistry(mockRegistryHost);
    let propA!: ModifiableProperty;
    let propB!: ModifiableProperty;
    try {
      propA = new ModifiableProperty(10, 'PropA');
      propB = new ModifiableProperty(10, 'PropB');
    } finally {
      setPropertyRegistry(null);
    }

    // 1. Premature computed read during BOOKING throws PrematureResolutionReadError
    registry.beginBooking();
    expect(() => propA.currentScore).toThrow(PrematureResolutionReadError);
    expect(() => propA.score).toThrow(PrematureResolutionReadError);

    // 2. Circular dependency PropA -> PropB -> PropA throws DependencyCycleError during RESOLVING
    const mockChar: any = { hooks: registry };
    propA.bookDynamicEffect(
      new DynamicPropertyEffect({
        status: 'FromB',
        property: 'PropA',
        modifierType: 'Generic',
        valueResolver: () => propB.currentScore
      }),
      mockChar
    );
    propB.bookDynamicEffect(
      new DynamicPropertyEffect({
        status: 'FromA',
        property: 'PropB',
        modifierType: 'Generic',
        valueResolver: () => propA.currentScore
      }),
      mockChar
    );

    expect(() => {
      registry.resolveAll(() => {
        void propA.currentScore;
      });
    }).toThrow(DependencyCycleError);

    // 3. Attempting to acquire a booking API mid-RESOLVING throws an error
    const midResolveRegistry = new HookRegistry();
    midResolveRegistry.beginBooking();
    expect(() => {
      midResolveRegistry.resolveAll(() => {
        midResolveRegistry.acquire(WEAPON_HOOKS);
      });
    }).toThrow(/Cannot acquire booking API 'weapons' while phase is RESOLVING/);
  });

  test('4. Any Effect subclass with a description presents it in character.Special alongside applying its real value or callback', () => {
    const filePath = path.join(__dirname, 'test_character_sheets', 'dein_test.txt');
    const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
    const character = new Character(lines);
    character.ParseCharacter();

    const staticBefore = character.ac.currentScore;
    EffectFactory({
      status: 'Test Static Relic',
      property: 'ac',
      modifierType: 'Deflection',
      value: 2,
      description: 'Grants +2 deflection AC and glows faintly.'
    }).ApplyEffect(character);
    expect(character.ac.currentScore).toBeGreaterThanOrEqual(staticBefore);
    expect(character.Special.list).toContainEqual(
      expect.objectContaining({
        status: 'Test Static Relic',
        description: 'Grants +2 deflection AC and glows faintly.'
      })
    );

    let callbackRan = false;
    EffectFactory({
      status: 'Test Mutating Relic',
      description: 'Activates a special combat stance.',
      callback: () => {
        callbackRan = true;
      }
    }).ApplyEffect(character);
    expect(callbackRan).toBe(true);
    expect(character.Special.list).toContainEqual(
      expect.objectContaining({
        status: 'Test Mutating Relic',
        description: 'Activates a special combat stance.'
      })
    );
  });
});
