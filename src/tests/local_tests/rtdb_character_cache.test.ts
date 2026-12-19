import {
  CHARACTER_CACHE_SCHEMA_VERSION,
  CachedCharacterDoc
} from '../../db/character_cache_types';
import {
  RtdbCharacterCache,
  RtdbHttpResponse,
  RtdbHttpTransport,
  isValidRtdbDocKey,
  resolveCharacterLinesWithCache,
  setRtdbCharacterCache
} from '../../server/services/rtdb_character_cache';
import { GDocsAdapter } from '../../server/character/gdocs_adapter';
import {
  MutateDoc,
  ResetDocSession,
  UpdateProperty
} from '../../server/services/gdoc_utilities';

class InMemoryRtdbTransport implements RtdbHttpTransport {
  public store = new Map<string, string>();
  public getCalls: string[] = [];
  public putCalls: Array<{ url: string; body: string }> = [];
  public deleteCalls: string[] = [];
  public failGet = false;
  public failPut = false;

  public get(url: string): RtdbHttpResponse | null {
    this.getCalls.push(url);
    if (this.failGet) {
      return { statusCode: 500, body: 'Internal Server Error' };
    }
    const val = this.store.get(url);
    return {
      statusCode: 200,
      body: val !== undefined ? val : 'null'
    };
  }

  public put(url: string, jsonBody: string): RtdbHttpResponse | null {
    this.putCalls.push({ url, body: jsonBody });
    if (this.failPut) {
      return { statusCode: 500, body: 'Permission denied' };
    }
    this.store.set(url, jsonBody);
    return {
      statusCode: 200,
      body: jsonBody
    };
  }

  public delete(url: string): RtdbHttpResponse | null {
    this.deleteCalls.push(url);
    this.store.delete(url);
    return {
      statusCode: 200,
      body: 'null'
    };
  }
}

describe('Track 1 Step 1: RTDB Character Lines Cache', () => {
  const DB_LINK = 'https://test-db.firebaseio.com/';
  const DOC_ID = '1Xo6O9bpBqeQfdYtkTIVaDW2pojFKAAHNsfeVWNXHyp8';
  const EXPECTED_URL = `https://test-db.firebaseio.com/characters/${DOC_ID}.json`;

  const SAMPLE_LINES = [
    'Bess Mockston',
    '(Half-Elf Bard 13)',
    'Hp: 74/74',
    'Prepared Spells:',
    'Level 1:',
    '[x]Cure Light Wounds',
    '[o]'
  ];

  test('isValidRtdbDocKey accepts Google Doc IDs and rejects file paths or forbidden RTDB key chars', () => {
    expect(isValidRtdbDocKey(DOC_ID)).toBe(true);
    expect(isValidRtdbDocKey('1_Is4lS5xB7Wz14-SKDw7NpWKI17FO6hFN6TzZjgbIaU')).toBe(true);
    expect(isValidRtdbDocKey('')).toBe(false);
    expect(isValidRtdbDocKey('C:\\Users\\test\\bess.txt')).toBe(false);
    expect(isValidRtdbDocKey('bad.key')).toBe(false);
    expect(isValidRtdbDocKey('bad$key')).toBe(false);
    expect(isValidRtdbDocKey('bad/key')).toBe(false);
  });

  test('cache miss reads from GDoc, writes lossless lines (including [x] and [o]) to RTDB, and subsequent read hits RTDB without reading GDoc', () => {
    const transport = new InMemoryRtdbTransport();
    const cache = new RtdbCharacterCache(transport, () => DB_LINK);
    const readFromGDoc = jest.fn(() => SAMPLE_LINES);
    const getModifiedTime = jest.fn(() => '2026-12-19T18:00:00.000Z');

    // 1. Cold read -> cache miss
    const lines1 = resolveCharacterLinesWithCache(DOC_ID, {
      cache,
      readLinesFromGDoc: readFromGDoc,
      getGDocModifiedTime: getModifiedTime,
      now: () => 1700000000000
    });

    expect(lines1).toEqual(SAMPLE_LINES);
    expect(readFromGDoc).toHaveBeenCalledTimes(1);
    expect(transport.putCalls).toHaveLength(1);
    expect(transport.putCalls[0].url).toBe(EXPECTED_URL);

    const stored: CachedCharacterDoc = JSON.parse(transport.putCalls[0].body);
    expect(stored).toEqual({
      lines: SAMPLE_LINES,
      lastSyncedGDocModifiedTime: '2026-12-19T18:00:00.000Z',
      updatedAt: 1700000000000,
      schemaVersion: CHARACTER_CACHE_SCHEMA_VERSION
    });

    // 2. Warm read with unchanged Drive modifiedTime -> cache hit!
    const lines2 = resolveCharacterLinesWithCache(DOC_ID, {
      cache,
      readLinesFromGDoc: readFromGDoc,
      getGDocModifiedTime: getModifiedTime
    });

    expect(lines2).toEqual(SAMPLE_LINES);
    expect(readFromGDoc).toHaveBeenCalledTimes(1); // Still 1: DocumentApp skipped!
    expect(transport.putCalls).toHaveLength(1);
  });

  test('stale Drive modifiedTime (manual edit in Google Docs) invalidates cache and refreshes RTDB', () => {
    const transport = new InMemoryRtdbTransport();
    const cache = new RtdbCharacterCache(transport, () => DB_LINK);
    let currentDocLines = ['Bess Mockston', 'Hp: 74/74'];
    let currentModifiedTime = '2026-12-19T18:00:00.000Z';

    const readFromGDoc = jest.fn(() => currentDocLines);
    const getModifiedTime = jest.fn(() => currentModifiedTime);

    // Seed cache
    resolveCharacterLinesWithCache(DOC_ID, {
      cache,
      readLinesFromGDoc: readFromGDoc,
      getGDocModifiedTime: getModifiedTime
    });
    expect(readFromGDoc).toHaveBeenCalledTimes(1);

    // Simulate player manually editing the Google Doc
    currentDocLines = ['Bess Mockston', 'Hp: 60/74'];
    currentModifiedTime = '2026-12-19T18:05:00.000Z';

    const refreshedLines = resolveCharacterLinesWithCache(DOC_ID, {
      cache,
      readLinesFromGDoc: readFromGDoc,
      getGDocModifiedTime: getModifiedTime
    });

    expect(refreshedLines).toEqual(['Bess Mockston', 'Hp: 60/74']);
    expect(readFromGDoc).toHaveBeenCalledTimes(2);
    expect(cache.get(DOC_ID)?.lines).toEqual(['Bess Mockston', 'Hp: 60/74']);
    expect(cache.get(DOC_ID)?.lastSyncedGDocModifiedTime).toBe('2026-12-19T18:05:00.000Z');
  });

  test('forceRefresh bypasses matching RTDB cache and overwrites RTDB with fresh GDoc lines', () => {
    const transport = new InMemoryRtdbTransport();
    const cache = new RtdbCharacterCache(transport, () => DB_LINK);
    let currentDocLines = ['Bess Mockston', 'Hp: 74/74'];
    const readFromGDoc = jest.fn(() => currentDocLines);
    const getModifiedTime = jest.fn(() => '2026-12-19T18:00:00.000Z');

    resolveCharacterLinesWithCache(DOC_ID, {
      cache,
      readLinesFromGDoc: readFromGDoc,
      getGDocModifiedTime: getModifiedTime
    });
    expect(readFromGDoc).toHaveBeenCalledTimes(1);

    currentDocLines = ['Bess Mockston', 'Hp: 70/74'];
    const forced = resolveCharacterLinesWithCache(
      DOC_ID,
      {
        cache,
        readLinesFromGDoc: readFromGDoc,
        getGDocModifiedTime: getModifiedTime
      },
      { forceRefresh: true }
    );

    expect(forced).toEqual(['Bess Mockston', 'Hp: 70/74']);
    expect(readFromGDoc).toHaveBeenCalledTimes(2);
    expect(cache.get(DOC_ID)?.lines).toEqual(['Bess Mockston', 'Hp: 70/74']);
  });

  test('schemaVersion mismatch treats cached entry as stale and refreshes from GDoc', () => {
    const transport = new InMemoryRtdbTransport();
    transport.store.set(
      EXPECTED_URL,
      JSON.stringify({
        lines: ['Old Schema Line'],
        lastSyncedGDocModifiedTime: '2026-12-19T18:00:00.000Z',
        updatedAt: 1700000000000,
        schemaVersion: CHARACTER_CACHE_SCHEMA_VERSION - 1
      })
    );
    const cache = new RtdbCharacterCache(transport, () => DB_LINK);
    const readFromGDoc = jest.fn(() => SAMPLE_LINES);

    const lines = resolveCharacterLinesWithCache(DOC_ID, {
      cache,
      readLinesFromGDoc: readFromGDoc,
      getGDocModifiedTime: () => '2026-12-19T18:00:00.000Z'
    });

    expect(lines).toEqual(SAMPLE_LINES);
    expect(readFromGDoc).toHaveBeenCalledTimes(1);
    expect(cache.get(DOC_ID)?.schemaVersion).toBe(CHARACTER_CACHE_SCHEMA_VERSION);
  });

  test('falls back cleanly to GDoc when DB_LINK is unset, RTDB errors, or Drive modifiedTime is unavailable', () => {
    // Case A: DB_LINK unset
    const unconfiguredTransport = new InMemoryRtdbTransport();
    const unconfiguredCache = new RtdbCharacterCache(unconfiguredTransport, () => null);
    const readA = jest.fn(() => SAMPLE_LINES);
    expect(
      resolveCharacterLinesWithCache(DOC_ID, {
        cache: unconfiguredCache,
        readLinesFromGDoc: readA,
        getGDocModifiedTime: () => '2026-12-19T18:00:00.000Z'
      })
    ).toEqual(SAMPLE_LINES);
    expect(unconfiguredTransport.getCalls).toHaveLength(0);
    expect(unconfiguredTransport.putCalls).toHaveLength(0);

    // Case B: RTDB GET/PUT returns 500
    const failingTransport = new InMemoryRtdbTransport();
    failingTransport.failGet = true;
    failingTransport.failPut = true;
    const failingCache = new RtdbCharacterCache(failingTransport, () => DB_LINK);
    const readB = jest.fn(() => SAMPLE_LINES);
    expect(
      resolveCharacterLinesWithCache(DOC_ID, {
        cache: failingCache,
        readLinesFromGDoc: readB,
        getGDocModifiedTime: () => '2026-12-19T18:00:00.000Z'
      })
    ).toEqual(SAMPLE_LINES);
    expect(readB).toHaveBeenCalledTimes(1);

    // Case C: DriveApp unavailable (modifiedTime === null) -> never serves stale cache
    const transportC = new InMemoryRtdbTransport();
    const cacheC = new RtdbCharacterCache(transportC, () => DB_LINK);
    cacheC.set(DOC_ID, {
      lines: ['Stale Cached Line'],
      lastSyncedGDocModifiedTime: '2026-12-19T18:00:00.000Z',
      updatedAt: 1700000000000,
      schemaVersion: CHARACTER_CACHE_SCHEMA_VERSION
    });
    const readC = jest.fn(() => SAMPLE_LINES);
    expect(
      resolveCharacterLinesWithCache(DOC_ID, {
        cache: cacheC,
        readLinesFromGDoc: readC,
        getGDocModifiedTime: () => null
      })
    ).toEqual(SAMPLE_LINES);
    expect(readC).toHaveBeenCalledTimes(1);
  });

  describe('GDocsAdapter + MutateDoc integration', () => {
    const originalDocumentApp = (global as any).DocumentApp;
    const originalDriveApp = (global as any).DriveApp;

    afterEach(() => {
      (global as any).DocumentApp = originalDocumentApp;
      (global as any).DriveApp = originalDriveApp;
      setRtdbCharacterCache(null);
      ResetDocSession();
    });

    test('in-session MutateDoc forces GDocsAdapter.GetCharacterLines to read fresh mutated lines instead of pre-mutation RTDB cache', () => {
      const paragraphs = [
        { text: 'Bess Mockston' },
        { text: 'Hp: 74/74' }
      ];

      const makeParagraphObj = (entry: { text: string }) => ({
        getType: () => 'PARAGRAPH',
        getText: () => entry.text,
        setText: (t: string) => { entry.text = t; },
        asParagraph: function () { return this; },
        editAsText: () => ({
          getText: () => entry.text,
          setText: (t: string) => { entry.text = t; },
          getAttributes: () => ({}),
          getForegroundColor: () => '#000000',
          setAttributes: () => {},
          setForegroundColor: () => {},
          setStrikethrough: () => {},
          replaceText: (pattern: string, replacement: string) => {
            entry.text = entry.text.replace(pattern, replacement);
          },
          deleteText: (start: number, endInclusive: number) => {
            entry.text = entry.text.slice(0, start) + entry.text.slice(endInclusive + 1);
          },
          insertText: (idx: number, str: string) => {
            entry.text = entry.text.slice(0, idx) + str + entry.text.slice(idx);
          }
        })
      });

      const mockDoc = {
        getBody: () => ({
          getText: () => paragraphs.map(p => p.text).join('\n'),
          getParagraphs: () => paragraphs.map(makeParagraphObj),
          getNumChildren: () => paragraphs.length,
          getChild: (i: number) => makeParagraphObj(paragraphs[i])
        })
      };

      const openByIdMock = jest.fn(() => mockDoc);
      (global as any).DocumentApp = {
        openById: openByIdMock,
        ElementType: { PARAGRAPH: 'PARAGRAPH', LIST_ITEM: 'LIST_ITEM' }
      };

      let driveModifiedIso = '2026-12-19T18:00:00.000Z';
      (global as any).DriveApp = {
        getFileById: () => ({
          getLastUpdated: () => new Date(driveModifiedIso)
        })
      };

      const transport = new InMemoryRtdbTransport();
      const cache = new RtdbCharacterCache(transport, () => DB_LINK);
      setRtdbCharacterCache(cache);

      const gdocsAdapter = new GDocsAdapter();

      // 1. First read populates RTDB cache from GDoc
      expect(gdocsAdapter.GetCharacterLines(DOC_ID)).toEqual(['Bess Mockston', 'Hp: 74/74']);
      expect(openByIdMock).toHaveBeenCalledTimes(1);

      // 2. Simulate new GAS execution (reset DocSession); warm read hits RTDB without calling DocumentApp.openById!
      ResetDocSession();
      expect(gdocsAdapter.GetCharacterLines(DOC_ID)).toEqual(['Bess Mockston', 'Hp: 74/74']);
      expect(openByIdMock).toHaveBeenCalledTimes(1); // Still 1!

      // 3. Mutate HP inside GAS execution while Drive's lastUpdated hasn't settled yet
      expect(UpdateProperty(DOC_ID, 'Hp', 50).success).toBe(true);
      expect(openByIdMock).toHaveBeenCalledTimes(2);

      // Re-reading lines in the same execution MUST return the mutated HP (50/74), not cached 74/74!
      const postMutationLines = gdocsAdapter.GetCharacterLines(DOC_ID);
      expect(postMutationLines).toEqual(['Bess Mockston', 'Hp: 50/74']);
      expect(cache.get(DOC_ID)?.lines).toEqual(['Bess Mockston', 'Hp: 50/74']);
      expect(cache.get(DOC_ID)?.lastSyncedGDocModifiedTime).toBe('');

      // 4. Next GAS execution after GAS flushes DocumentApp and Drive timestamp updates
      ResetDocSession();
      driveModifiedIso = '2026-12-19T18:01:00.000Z';
      expect(gdocsAdapter.GetCharacterLines(DOC_ID)).toEqual(['Bess Mockston', 'Hp: 50/74']);
      expect(cache.get(DOC_ID)?.lastSyncedGDocModifiedTime).toBe('2026-12-19T18:01:00.000Z');

      // 5. Subsequent reads hit RTDB cache again with zero DocumentApp calls
      const callsBefore = openByIdMock.mock.calls.length;
      ResetDocSession();
      expect(gdocsAdapter.GetCharacterLines(DOC_ID)).toEqual(['Bess Mockston', 'Hp: 50/74']);
      expect(openByIdMock).toHaveBeenCalledTimes(callsBefore);

      // Keep unused import check clean by exercising MutateDoc directly once
      MutateDoc(DOC_ID, () => {});
    });
  });
});
