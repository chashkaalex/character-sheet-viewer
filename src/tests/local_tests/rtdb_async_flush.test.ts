import { GDocsAdapter } from '../../server/character/gdocs_adapter';
import { ResetDocSession } from '../../server/services/gdoc_utilities';
import {
  RtdbCharacterCache,
  RtdbHttpResponse,
  RtdbHttpTransport,
  setRtdbCharacterCache
} from '../../server/services/rtdb_character_cache';
import {
  cancelPendingBackgroundSyncFlush,
  SYNC_FLUSH_DEBOUNCE_MS,
  scheduleBackgroundSyncFlush,
  triggerImmediateBackgroundSyncFlush
} from '../../client/ts/character_script';

class InMemoryRtdbTransport implements RtdbHttpTransport {
  public store = new Map<string, string>();
  public getCalls: string[] = [];
  public putCalls: Array<{ url: string; body: string }> = [];
  public deleteCalls: string[] = [];

  public get(url: string): RtdbHttpResponse | null {
    this.getCalls.push(url);
    const val = this.store.get(url);
    return {
      statusCode: 200,
      body: val !== undefined ? val : 'null'
    };
  }

  public put(url: string, jsonBody: string): RtdbHttpResponse | null {
    this.putCalls.push({ url, body: jsonBody });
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

function createMockGDoc(initialLines: string[], onSaveAndClose?: () => void) {
  const entries = initialLines.map(text => ({ text }));

  const makeParagraph = (entry: { text: string }) => {
    const p: any = {
      getType: () => 'PARAGRAPH',
      getText: () => entry.text,
      setText: (t: string) => {
        entry.text = t;
      },
      asParagraph: function () {
        return this;
      },
      removeFromParent: () => {
        const idx = entries.indexOf(entry);
        if (idx !== -1) entries.splice(idx, 1);
      },
      editAsText: () => ({
        getText: () => entry.text,
        setText: (t: string) => {
          entry.text = t;
        },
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
    };
    return p;
  };

  const saveAndCloseMock = jest.fn(() => {
    if (onSaveAndClose) onSaveAndClose();
  });

  const doc = {
    getBody: () => ({
      getText: () => entries.map(e => e.text).join('\n'),
      getParagraphs: () => entries.map(makeParagraph),
      getNumChildren: () => entries.length,
      getChild: (i: number) => makeParagraph(entries[i]),
      getChildIndex: (p: any) => entries.findIndex(e => e.text === p.getText()),
      insertParagraph: (index: number, newLine: string) => {
        const newEntry = { text: newLine };
        entries.splice(index, 0, newEntry);
        return makeParagraph(newEntry);
      }
    }),
    saveAndClose: saveAndCloseMock
  };

  return { doc, entries, saveAndCloseMock };
}

describe('Track 1 Step 2: Fast RTDB-First Mutations & Event-Driven GDoc Flush', () => {
  const DB_LINK = 'https://test-db.firebaseio.com/';
  const DOC_ID = '1Xo6O9bpBqeQfdYtkTIVaDW2pojFKAAHNsfeVWNXHyp8';

  const originalDocumentApp = (global as any).DocumentApp;
  const originalDriveApp = (global as any).DriveApp;
  const originalLockService = (global as any).LockService;
  const originalGoogle = (global as any).google;

  afterEach(() => {
    (global as any).DocumentApp = originalDocumentApp;
    (global as any).DriveApp = originalDriveApp;
    (global as any).LockService = originalLockService;
    (global as any).google = originalGoogle;
    cancelPendingBackgroundSyncFlush();
    setRtdbCharacterCache(null);
    ResetDocSession();
    jest.useRealTimers();
  });

  test('1. Warm mutations execute purely against RTDB with ZERO DocumentApp calls, then FlushPendingSync replays all ops in a single GDoc open + saveAndClose', () => {
    let driveModifiedIso = '2026-12-19T20:00:00.000Z';
    const { doc, entries, saveAndCloseMock } = createMockGDoc(
      ['Bess Mockston', '(Half-Elf Bard 13)', 'Hp: 74/74', 'Statuses:', 'Skills:'],
      () => {
        driveModifiedIso = '2026-12-19T20:05:00.000Z';
      }
    );

    const openByIdMock = jest.fn(() => doc);
    (global as any).DocumentApp = {
      openById: openByIdMock,
      ElementType: { PARAGRAPH: 'PARAGRAPH', LIST_ITEM: 'LIST_ITEM' }
    };
    (global as any).DriveApp = {
      getFileById: () => ({ getLastUpdated: () => new Date(driveModifiedIso) })
    };

    const waitLockMock = jest.fn();
    const releaseLockMock = jest.fn();
    (global as any).LockService = {
      getScriptLock: () => ({
        waitLock: waitLockMock,
        releaseLock: releaseLockMock
      })
    };

    const transport = new InMemoryRtdbTransport();
    const cache = new RtdbCharacterCache(transport, () => DB_LINK);
    setRtdbCharacterCache(cache);

    const gdocsAdapter = new GDocsAdapter();

    // Seed RTDB cache on initial load (1 DocumentApp.openById)
    expect(gdocsAdapter.GetCharacterLines(DOC_ID)).toContain('Hp: 74/74');
    expect(openByIdMock).toHaveBeenCalledTimes(1);
    expect(gdocsAdapter.HasPendingSync(DOC_ID)).toBe(false);

    // Simulate separate GAS executions performing mutations
    ResetDocSession();
    expect(gdocsAdapter.UpdateHp(DOC_ID, 60).success).toBe(true);
    expect(gdocsAdapter.AddStatus(DOC_ID, 'Haste: 1 rounds/13 rounds').success).toBe(true);

    // ZERO additional DocumentApp.openById calls during mutations!
    expect(openByIdMock).toHaveBeenCalledTimes(1);
    expect(gdocsAdapter.HasPendingSync(DOC_ID)).toBe(true);
    expect(waitLockMock).toHaveBeenCalledTimes(2);
    expect(releaseLockMock).toHaveBeenCalledTimes(2);

    // Reading lines returns the mutated RTDB lines immediately (even before Google Doc is updated!)
    const hotLines = gdocsAdapter.GetCharacterLines(DOC_ID);
    expect(hotLines).toContain('Hp: 60/74');
    expect(hotLines).toContain('Haste: 1 rounds/13 rounds');
    expect(openByIdMock).toHaveBeenCalledTimes(1);
    // Backing Google Doc still has original lines until flush fires
    expect(entries.map(e => e.text)).toContain('Hp: 74/74');

    // Background FlushPendingSync replays both queued ops onto Google Doc in ONE openById + saveAndClose
    ResetDocSession();
    const flushRes = gdocsAdapter.FlushPendingSync(DOC_ID);
    expect(flushRes).toEqual({ success: true, flushedCount: 2 });
    expect(openByIdMock).toHaveBeenCalledTimes(2); // Only 1 open for the entire 2-op replay batch!
    expect(saveAndCloseMock).toHaveBeenCalledTimes(1);
    expect(gdocsAdapter.HasPendingSync(DOC_ID)).toBe(false);

    // Backing Google Doc now reflects both replayed edits
    const gdocTexts = entries.map(e => e.text);
    expect(gdocTexts).toContain('Hp: 60/74');
    expect(gdocTexts).toContain('Haste: 1 rounds/13 rounds');

    // And RTDB cache now has empty pendingOps + updated Drive timestamp, so next read hits RTDB cleanly
    expect(cache.get(DOC_ID)?.pendingOps).toBeUndefined();
    expect(cache.get(DOC_ID)?.lastSyncedGDocModifiedTime).toBe('2026-12-19T20:05:00.000Z');

    const callsBeforeWarmRead = openByIdMock.mock.calls.length;
    expect(gdocsAdapter.GetCharacterLines(DOC_ID)).toContain('Hp: 60/74');
    expect(openByIdMock).toHaveBeenCalledTimes(callsBeforeWarmRead);
  });

  test('2. Refresh Data (forceRefresh) flushes pending RTDB ops first and then reads manual Google Doc edits without losing either', () => {
    let driveModifiedIso = '2026-12-19T20:00:00.000Z';
    const { doc, entries } = createMockGDoc(
      ['Bess Mockston', 'Hp: 74/74', 'Statuses:', 'Battle Gear:', 'Short Sword'],
      () => {
        driveModifiedIso = '2026-12-19T20:10:00.000Z';
      }
    );

    (global as any).DocumentApp = {
      openById: jest.fn(() => doc),
      ElementType: { PARAGRAPH: 'PARAGRAPH', LIST_ITEM: 'LIST_ITEM' }
    };
    (global as any).DriveApp = {
      getFileById: () => ({ getLastUpdated: () => new Date(driveModifiedIso) })
    };

    const transport = new InMemoryRtdbTransport();
    const cache = new RtdbCharacterCache(transport, () => DB_LINK);
    setRtdbCharacterCache(cache);
    const gdocsAdapter = new GDocsAdapter();

    // 1. Initial load seeds RTDB
    gdocsAdapter.GetCharacterLines(DOC_ID);

    // 2. Player mutates HP in the app (queued in RTDB, not yet flushed to GDoc)
    ResetDocSession();
    expect(gdocsAdapter.UpdateHp(DOC_ID, 52).success).toBe(true);
    expect(gdocsAdapter.HasPendingSync(DOC_ID)).toBe(true);

    // 3. Meanwhile, player ALSO manually adds "Potion of Fly" directly in Google Docs
    entries.push({ text: 'Potion of Fly' });
    driveModifiedIso = '2026-12-19T20:08:00.000Z';

    // 4. Player clicks Refresh Data (forceRefresh = true)
    ResetDocSession();
    const refreshedLines = gdocsAdapter.GetCharacterLines(DOC_ID, true);

    // Both the pending in-app HP edit AND the manual Google Doc item edit are preserved!
    expect(refreshedLines).toContain('Hp: 52/74');
    expect(refreshedLines).toContain('Potion of Fly');
    expect(gdocsAdapter.HasPendingSync(DOC_ID)).toBe(false);
    expect(cache.get(DOC_ID)?.pendingOps).toBeUndefined();
  });

  test('3. RunBatch collapses multi-op sequences (like OnLongRest / OnRoundsElapsed) into a single RTDB PUT', () => {
    const { doc } = createMockGDoc(['Bess Mockston', 'Hp: 74/74', 'Statuses:', 'Bless: 1 rounds/10 rounds', 'Skills:']);
    (global as any).DocumentApp = {
      openById: jest.fn(() => doc),
      ElementType: { PARAGRAPH: 'PARAGRAPH', LIST_ITEM: 'LIST_ITEM' }
    };
    (global as any).DriveApp = {
      getFileById: () => ({ getLastUpdated: () => new Date('2026-12-19T20:00:00.000Z') })
    };

    const transport = new InMemoryRtdbTransport();
    const cache = new RtdbCharacterCache(transport, () => DB_LINK);
    setRtdbCharacterCache(cache);
    const gdocsAdapter = new GDocsAdapter();

    // Seed cache (1 PUT)
    gdocsAdapter.GetCharacterLines(DOC_ID);
    const putsAfterSeed = transport.putCalls.length;
    expect(putsAfterSeed).toBe(1);

    // Execute 4 mutations inside a nested RunBatch
    gdocsAdapter.RunBatch(DOC_ID, () => {
      gdocsAdapter.RemoveAllStatuses(DOC_ID);
      gdocsAdapter.RunBatch(DOC_ID, () => {
        gdocsAdapter.AddStatus(DOC_ID, 'Haste: 1 rounds/10 rounds');
        gdocsAdapter.AddStatus(DOC_ID, 'Prayer: 1 rounds/10 rounds');
      });
      gdocsAdapter.UpdateHp(DOC_ID, 70);
    });

    // Only ONE additional PUT to RTDB for all 4 operations combined!
    expect(transport.putCalls.length).toBe(putsAfterSeed + 1);
    const saved = cache.get(DOC_ID)!;
    expect(saved.pendingOps).toHaveLength(4);
    expect(saved.lines).toContain('Hp: 70/74');
    expect(saved.lines).toContain('Haste: 1 rounds/10 rounds');
    expect(saved.lines).toContain('Prayer: 1 rounds/10 rounds');
    expect(saved.lines).not.toContain('Bless: 1 rounds/10 rounds');
  });

  test('4. Client scheduleBackgroundSyncFlush coalesces rapid bursts and triggerImmediateBackgroundSyncFlush flushes on tab hide', () => {
    jest.useFakeTimers();
    const flushRpcMock = jest.fn();
    const runner = {
      withFailureHandler: jest.fn(() => ({
        FlushPendingSync: flushRpcMock
      }))
    };
    (global as any).google = { script: { run: runner } };
    if (typeof window !== 'undefined') {
      (window as any).google = (global as any).google;
    }

    // 3 rapid mutations within 1 second -> coalesced into a single background flush after debounce window
    scheduleBackgroundSyncFlush(DOC_ID);
    jest.advanceTimersByTime(800);
    scheduleBackgroundSyncFlush(DOC_ID);
    jest.advanceTimersByTime(800);
    scheduleBackgroundSyncFlush(DOC_ID);

    expect(flushRpcMock).not.toHaveBeenCalled();

    jest.advanceTimersByTime(SYNC_FLUSH_DEBOUNCE_MS);
    expect(flushRpcMock).toHaveBeenCalledTimes(1);
    expect(flushRpcMock).toHaveBeenCalledWith(DOC_ID);

    // Tab hide while pending -> flushes immediately and does not double-fire when timer expires
    scheduleBackgroundSyncFlush(DOC_ID);
    triggerImmediateBackgroundSyncFlush();
    expect(flushRpcMock).toHaveBeenCalledTimes(2);

    jest.advanceTimersByTime(SYNC_FLUSH_DEBOUNCE_MS * 2);
    expect(flushRpcMock).toHaveBeenCalledTimes(2);
  });
});
