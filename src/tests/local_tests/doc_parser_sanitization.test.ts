import { ParseDocLines, MUST_HAVE_SECTION_NAMES, SECTION_NAMES } from '../../server/character/parsers/doc_parser';
import { NON_STANDARD_LINE_BREAKS } from '../../server/character/parser_utils';
import { ParseGDocToRawLines, ReplaceSoftWithHardReturns, ResetDocSession } from '../../server/services/gdoc_utilities';
import { CharacterSession } from '../../server/character/character_session';
import { Character } from '../../server/character/character';

function buildMinimalValidLines(extraLines: string[] = []): string[] {
  return [
    'Dein Test',
    'Dwarf Crusader 10',
    'Hp: 85/85; Speed: 20 ft.',
    'Attack: +10',
    'Str 16 (+3)',
    'Dex 12 (+1)',
    'Con 18 (+4)',
    'Int 10 (+0)',
    'Wis 14 (+2)',
    'Cha 12 (+1)',
    'Statuses:',
    'Feats:',
    'Power Attack',
    'Special Abilities:',
    'Racial Traits:',
    'Bonus Abilities:',
    'Skills:',
    'Balance +1',
    ...extraLines
  ];
}

describe('doc_parser sanitization and optional Personal Information', () => {
  test('Personal Information is in SECTION_NAMES but not in MUST_HAVE_SECTION_NAMES', () => {
    expect(SECTION_NAMES).toContain('Personal Information');
    expect(MUST_HAVE_SECTION_NAMES).not.toContain('Personal Information');
  });

  test('ParseDocLines succeeds without a Personal Information section', () => {
    const result = ParseDocLines(buildMinimalValidLines());
    expect(result.success).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.sectionLines['Personal Information']).toBeUndefined();
  });

  test('ParseDocLines still treats Personal Information as a section boundary when present', () => {
    const result = ParseDocLines(
      buildMinimalValidLines([
        'Advancement:',
        'XP: 45000',
        '2026-12-25 - -40 - Amulet NatArmor+1',
        'Personal Information:',
        'Height/Weight: 5\'1"/220 lb.'
      ])
    );

    expect(result.success).toBe(true);
    expect(result.sectionLines['Advancement']).toEqual([
      'XP: 45000',
      '2026-12-25 - -40 - Amulet NatArmor+1'
    ]);
    expect(result.sectionLines['Personal Information']).toEqual([
      'Height/Weight: 5\'1"/220 lb.'
    ]);
  });

  test('ParseDocLines splits lines merged by any non-standard Unicode line break (\\r, \\u000b, \\u000c, \\u0085, \\u2028, \\u2029)', () => {
    const result = ParseDocLines(
      buildMinimalValidLines([
        'Advancement:',
        'XP: 45000\u000c2026-12-24 - +100 - Quest\u00852026-12-25 - -40 - Amulet NatArmor+1\rPersonal Information:\u000bHeight: 5\'1"\u2028Weight: 220 lb.\u2029Age: 62'
      ])
    );

    expect(result.success).toBe(true);
    expect(result.sectionLines['Advancement']).toEqual([
      'XP: 45000',
      '2026-12-24 - +100 - Quest',
      '2026-12-25 - -40 - Amulet NatArmor+1'
    ]);
    expect(result.sectionLines['Personal Information']).toEqual([
      'Height: 5\'1"',
      'Weight: 220 lb.',
      'Age: 62'
    ]);
  });

  test('ParseDocLines strips zero-width, BOM, soft-hyphen, and BiDi control characters from headers', () => {
    const result = ParseDocLines([
      'Dein Test',
      'Dwarf Crusader 10',
      'Hp: 85/85; Speed: 20 ft.',
      'Attack: +10',
      'Str 16 (+3)',
      'Dex 12 (+1)',
      'Con 18 (+4)',
      'Int 10 (+0)',
      'Wis 14 (+2)',
      'Cha 12 (+1)',
      '\u200eStatuses:',
      '\ufeffFeats:',
      'Power Attack',
      '\u200bSpecial Abilities:',
      'Racial\u00ad Traits:',
      '\u200fBonus Abilities:',
      'Skills\u2060:',
      'Balance +1',
      '\u200e\u200bPersonal Information\u200f:',
      'Age: 62'
    ]);

    expect(result.success).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.sectionLines['Personal Information']).toEqual(['Age: 62']);
  });
});

describe('ParseGDocToRawLines soft-return (\\r and \\u000b) handling', () => {
  const originalDocumentApp = (global as any).DocumentApp;
  const originalDocs = (global as any).Docs;

  afterEach(() => {
    (global as any).DocumentApp = originalDocumentApp;
    (global as any).Docs = originalDocs;
    ResetDocSession();
    CharacterSession.reset();
  });

  test('triggers Docs.Documents.batchUpdate when DocumentApp body.getText() contains \\r', () => {
    const batchUpdateMock = jest.fn();
    const saveAndCloseMock = jest.fn();

    let openCount = 0;
    const openByIdMock = jest.fn(() => {
      openCount++;
      if (openCount === 1) {
        return {
          getBody: () => ({
            getText: () => '2026-12-25 - -40 - Amulet\rPersonal Information:',
            getParagraphs: () => [
              { getText: () => '2026-12-25 - -40 - Amulet\rPersonal Information:', getType: () => 'PARAGRAPH' }
            ]
          }),
          saveAndClose: saveAndCloseMock
        };
      }
      return {
        getBody: () => ({
          getText: () => '2026-12-25 - -40 - Amulet\nPersonal Information:',
          getParagraphs: () => [
            { getText: () => '2026-12-25 - -40 - Amulet', getType: () => 'PARAGRAPH' },
            { getText: () => 'Personal Information:', getType: () => 'PARAGRAPH' }
          ]
        }),
        saveAndClose: saveAndCloseMock
      };
    });

    (global as any).DocumentApp = {
      openById: openByIdMock,
      ElementType: { LIST_ITEM: 'LIST_ITEM', PARAGRAPH: 'PARAGRAPH' }
    };
    (global as any).Docs = {
      Documents: {
        batchUpdate: batchUpdateMock
      }
    };

    const lines = ParseGDocToRawLines('cr-soft-return-doc');

    expect(lines).toEqual(['2026-12-25 - -40 - Amulet', 'Personal Information:']);
    expect(saveAndCloseMock).toHaveBeenCalledTimes(1);
    expect(batchUpdateMock).toHaveBeenCalledTimes(1);
    expect(openByIdMock).toHaveBeenCalledTimes(2);
  });

  test('still splits paragraphs on \\r and \\u000b if ReplaceSoftWithHardReturns fails (e.g. read-only doc)', () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const batchUpdateMock = jest.fn(() => {
      throw new Error('Permission denied');
    });
    const saveAndCloseMock = jest.fn();

    const openByIdMock = jest.fn(() => ({
      getBody: () => ({
        getText: () => '2026-12-25 - -40 - Amulet\rPersonal Information:\u000bHeight: 5\'1"',
        getParagraphs: () => [
          {
            getText: () => '2026-12-25 - -40 - Amulet\rPersonal Information:\u000bHeight: 5\'1"',
            getType: () => 'PARAGRAPH'
          }
        ]
      }),
      saveAndClose: saveAndCloseMock
    }));

    (global as any).DocumentApp = {
      openById: openByIdMock,
      ElementType: { LIST_ITEM: 'LIST_ITEM', PARAGRAPH: 'PARAGRAPH' }
    };
    (global as any).Docs = {
      Documents: {
        batchUpdate: batchUpdateMock
      }
    };

    try {
      const lines = ParseGDocToRawLines('readonly-soft-return-doc');
      expect(lines).toEqual([
        '2026-12-25 - -40 - Amulet',
        'Personal Information:',
        'Height: 5\'1"'
      ]);
      expect(batchUpdateMock).toHaveBeenCalledTimes(1);
    } finally {
      warnSpy.mockRestore();
    }
  });

  test('ReplaceSoftWithHardReturns replaces all non-standard line breaks in a single batchUpdate', () => {
    const batchUpdateMock = jest.fn();
    (global as any).Docs = {
      Documents: {
        batchUpdate: batchUpdateMock
      }
    };

    ReplaceSoftWithHardReturns('any-doc-id');

    expect(batchUpdateMock).toHaveBeenCalledTimes(1);
    const [payload, docId] = batchUpdateMock.mock.calls[0];
    expect(docId).toBe('any-doc-id');
    expect(payload.requests).toHaveLength(NON_STANDARD_LINE_BREAKS.length);
    const replacedChars = payload.requests.map((r: any) => r.replaceAllText.containsText.text);
    expect(replacedChars).toEqual([...NON_STANDARD_LINE_BREAKS]);
    payload.requests.forEach((r: any) => {
      expect(r.replaceAllText.replaceText).toBe('\n');
      expect(r.replaceAllText.containsText.matchCase).toBe(true);
    });
  });

  test('triggers cleanup when body contains Unicode Line Separator (\\u2028) or Paragraph Separator (\\u2029)', () => {
    const batchUpdateMock = jest.fn();
    const saveAndCloseMock = jest.fn();

    let openCount = 0;
    const openByIdMock = jest.fn(() => {
      openCount++;
      if (openCount === 1) {
        return {
          getBody: () => ({
            getText: () => 'Line1\u2028Line2\u2029Line3',
            getParagraphs: () => [
              { getText: () => 'Line1\u2028Line2\u2029Line3', getType: () => 'PARAGRAPH' }
            ]
          }),
          saveAndClose: saveAndCloseMock
        };
      }
      return {
        getBody: () => ({
          getText: () => 'Line1\nLine2\nLine3',
          getParagraphs: () => [
            { getText: () => 'Line1', getType: () => 'PARAGRAPH' },
            { getText: () => 'Line2', getType: () => 'PARAGRAPH' },
            { getText: () => 'Line3', getType: () => 'PARAGRAPH' }
          ]
        }),
        saveAndClose: saveAndCloseMock
      };
    });

    (global as any).DocumentApp = {
      openById: openByIdMock,
      ElementType: { LIST_ITEM: 'LIST_ITEM', PARAGRAPH: 'PARAGRAPH' }
    };
    (global as any).Docs = {
      Documents: {
        batchUpdate: batchUpdateMock
      }
    };

    const lines = ParseGDocToRawLines('unicode-sep-doc');
    expect(lines).toEqual(['Line1', 'Line2', 'Line3']);
    expect(batchUpdateMock).toHaveBeenCalledTimes(1);
    expect(openByIdMock).toHaveBeenCalledTimes(2);
  });
});

describe('Sheet Settings section parsing', () => {
  test('Sheet Settings is in SECTION_NAMES alongside legacy Parties Membership alias', () => {
    expect(SECTION_NAMES).toContain('Sheet Settings');
    expect(SECTION_NAMES).toContain('Parties Membership');
  });

  test('Character parses partyName and rolzRoomId from Sheet Settings regardless of line order or app link', () => {
    const lines = buildMinimalValidLines([
      'Sheet Settings',
      'https://script.google.com/macros/s/example/exec?docId=123',
      'Rolz Room ID: 1jgtoswkc0',
      'TeamD20_T&E'
    ]);
    const character = new Character(lines);
    character.ParseCharacter();
    expect(character.partyName).toBe('TeamD20_T&E');
    expect(character.rolzRoomId).toBe('1jgtoswkc0');
  });

  test('Character parses explicit Party: label inside Sheet Settings', () => {
    const lines = buildMinimalValidLines([
      'Sheet Settings:',
      'App Link: https://script.google.com/macros/s/example/exec?docId=123',
      'Party: TeamD20_T&E',
      'Rolz Room ID: abc123'
    ]);
    const character = new Character(lines);
    character.ParseCharacter();
    expect(character.partyName).toBe('TeamD20_T&E');
    expect(character.rolzRoomId).toBe('abc123');
  });

  test('Character remains backwards-compatible with legacy Parties Membership section', () => {
    const lines = buildMinimalValidLines([
      'Parties Membership',
      'TeamD20_T&E',
      'Rolz Room ID: legacy123'
    ]);
    const character = new Character(lines);
    character.ParseCharacter();
    expect(character.partyName).toBe('TeamD20_T&E');
    expect(character.rolzRoomId).toBe('legacy123');
  });

  test('Bonus Ability Dwarwen Knowledge / Dwarven Knowledge parses without warnings', () => {
    const lines = buildMinimalValidLines().map(line =>
      line === 'Bonus Abilities:'
        ? 'Bonus Abilities:\nDwarwen Knowledge (+1 on all Knowledge rolls in which anything dwarf related is involved)'
        : line
    );
    const character = new Character(lines);
    character.ParseCharacter();
    expect(character.parseWarnings.some(w => /dwar/i.test(w))).toBe(false);
    expect(character.Special.list).toContainEqual(
      expect.objectContaining({
        status: 'Dwarven Knowledge',
        description: '+1 on all Knowledge rolls in which anything dwarf-related is involved.'
      })
    );
  });

  test('Consumables section parses cleanly without equipping Body slot or emitting weight warnings for components/poisons/alchemist fire', () => {
    const lines = buildMinimalValidLines([
      'Battle Gear:',
      'Robe of Greater Resistance +2',
      'Consumables:',
      'Alchemist fire',
      'Apple from the cursed Tree',
      'Armor Details for Heroics (1)',
      'Bands of steel component (4)',
      'Bloodstar component (4)',
      'Drider cobwebs',
      'Drow poison',
      'Evaporation poison',
      'Glowing shrooms pollen wrapped in leaves',
      'Poison from quasit'
    ]);
    const character = new Character(lines);
    character.ParseCharacter();
    expect(character.parseWarnings).toEqual([]);
    expect(character.possessions.some(i => i.name === 'Alchemist fire' && i.weight === 1)).toBe(true);
    expect(character.possessions.some(i => i.name === 'Armor Details for Heroics' && i.bodySlot === null)).toBe(true);
  });
});
