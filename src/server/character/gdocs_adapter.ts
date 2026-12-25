import { QueuedDocOpPayload } from '../../db/character_cache_types';
import { DocumentAdapter } from './document_adapter';
import { CharacterSession } from './character_session';
import { AdapterResult } from './common_types';
import type { ApplyLevelUpPayload } from './level_up';
import { ExtractManeuverFromLine, ComputeManeuverPrefixEdit, ManeuverStateUpdate } from './maneuvers';
import { IsSectionLine } from './parsers/doc_parser';
import { normalizeQuotes, sanitizeDbLink } from './parser_utils';

import {
    ParseGDocToRawLines,
    UpdateProperty,
    UpdateSection,
    RemoveLineFromSection,
    ClearSection,
    GetSpellListItem,
    DecrementSpontaneousSlotsInGDoc,
    GetPartyMembersFromGDoc,
    PartyData,
    ReplenishPreparedSpellsInGDoc,
    ReplenishSpontaneousSlotsInGDoc,
    MoveItemInGDoc,
    ConsumeItemInGDoc,
    MutateDoc,
    EnsureDocSessionCurrent,
    GetGDocModifiedTime,
    ConsumeDocMutatedFlag,
    SaveAndCloseDoc,
    GetScriptProperty,
    UpdateXpInGDoc,
    ApplyLevelUpInGDoc
} from '../services/gdoc_utilities';
import {
    flushPendingOpsToGDoc,
    FlushResult,
    getRtdbCharacterCache,
    mutateCharacterInRtdb,
    resolveCharacterLinesWithCache
} from '../services/rtdb_character_cache';

/**
 * Google Docs implementation of the DocumentAdapter.
 * Uses Firebase RTDB as a fast hot-line cache + pendingOps queue when configured,
 * replaying targeted edits asynchronously to Google Docs (with transparent fallback to direct GDoc edits).
 */
export class GDocsAdapter extends DocumentAdapter {
    EnsureSessionCurrent(_docId: string): void {
        EnsureDocSessionCurrent();
    }

    HasPendingSync(docId: string): boolean {
        return getRtdbCharacterCache().hasLastKnownPendingSync(docId);
    }

    FlushPendingSync(docId: string): FlushResult {
        return flushPendingOpsToGDoc(docId, {
            cache: getRtdbCharacterCache(),
            replayOpToGDoc: (id, op) => this.replayOpToGDoc(id, op),
            saveAndCloseGDoc: SaveAndCloseDoc,
            getGDocModifiedTime: GetGDocModifiedTime
        });
    }

    RunBatch<T>(docId: string, fn: () => T): T {
        return getRtdbCharacterCache().runBatch(docId, fn);
    }

    /**
     * Applies `op` against the fast RTDB line cache + pendingOps queue first;
     * transparently falls back to direct synchronous Google Doc mutation if RTDB is unconfigured or unreachable.
     */
    private applyMutation(
        docId: string,
        op: QueuedDocOpPayload
    ): AdapterResult & { removedLineText?: string } {
        const rtdbRes = mutateCharacterInRtdb(docId, op, {
            cache: getRtdbCharacterCache(),
            readLinesFromGDoc: ParseGDocToRawLines,
            getGDocModifiedTime: GetGDocModifiedTime
        });

        if (rtdbRes !== null) {
            if (rtdbRes.success) {
                CharacterSession.reset(docId);
            }
            return {
                success: rtdbRes.success,
                ...(rtdbRes.error !== undefined ? { error: rtdbRes.error } : {}),
                ...(rtdbRes.removedLineText !== undefined ? { removedLineText: rtdbRes.removedLineText } : {})
            };
        }

        return this.replayOpToGDoc(docId, op);
    }

    /**
     * Executes a single targeted edit directly against Google Docs via DocumentApp.
     * Used both by background FlushPendingSync replay and as the direct fallback when RTDB is unavailable.
     */
    public replayOpToGDoc(
        docId: string,
        op: QueuedDocOpPayload
    ): AdapterResult & { removedLineText?: string } {
        switch (op.type) {
            case 'UpdateHp':
                return UpdateProperty(docId, 'Hp', op.newHp);
            case 'AddStatus':
                return UpdateSection(docId, 'Statuses', op.statusLine);
            case 'RemoveStatus':
                return RemoveLineFromSection(docId, 'Statuses', op.statusLine);
            case 'RemoveAllStatuses':
                return ClearSection(docId, 'Statuses');
            case 'MarkSpellAsCast':
                return this.markSpellAsCastInGDoc(
                    docId,
                    op.casterClass,
                    op.spellLevel,
                    op.slotIndex,
                    op.spellName,
                    op.isSpontaneous
                );
            case 'DecrementSpontaneousSlots': {
                const sectionName = 'Prepared Spells';
                let marker = `Level ${op.spellLevel}:`;
                if (op.casterClass === 'Bard' && op.spellLevel === 'songs') {
                    marker = 'songs:';
                }
                return DecrementSpontaneousSlotsInGDoc(docId, sectionName, marker);
            }
            case 'SetPreparedSpell':
                return this.setPreparedSpellInGDoc(
                    docId,
                    op.casterClass,
                    op.spellLevel,
                    op.slotIndex,
                    op.spellName
                );
            case 'ReplenishPreparedSpells':
                return ReplenishPreparedSpellsInGDoc(docId, op.casterClass);
            case 'ReplenishSpontaneousSlots':
                return ReplenishSpontaneousSlotsInGDoc(docId, op.casterClass);
            case 'MoveItem':
                return MoveItemInGDoc(docId, op.itemName, op.fromSection, op.toSection);
            case 'ConsumeItem':
                return ConsumeItemInGDoc(docId, op.itemName, op.sectionName);
            case 'UpdateManeuverStates':
                return this.updateManeuverStatesInGDoc(docId, op.updates);
            case 'UpdateXp':
                return UpdateXpInGDoc(docId, op.newXp, op.logLine);
            case 'ApplyLevelUp':
                return ApplyLevelUpInGDoc(docId, op.payload);
        }
    }

    UpdateHp(docId: string, newHp: number): AdapterResult {
        return this.applyMutation(docId, { type: 'UpdateHp', newHp });
    }

    UpdateXp(docId: string, newXp: number, logLine?: string): AdapterResult {
        return this.applyMutation(docId, {
            type: 'UpdateXp',
            newXp,
            ...(logLine ? { logLine } : {})
        });
    }

    ApplyLevelUp(docId: string, payload: ApplyLevelUpPayload): AdapterResult {
        return this.applyMutation(docId, {
            type: 'ApplyLevelUp',
            payload
        });
    }

    AddStatus(docId: string, statusLine: string): AdapterResult {
        return this.applyMutation(docId, { type: 'AddStatus', statusLine });
    }

    RemoveStatus(docId: string, statusLine: string): AdapterResult {
        return this.applyMutation(docId, { type: 'RemoveStatus', statusLine });
    }

    RemoveAllStatuses(docId: string): AdapterResult {
        return this.applyMutation(docId, { type: 'RemoveAllStatuses' });
    }

    MarkSpellAsCast(
        docId: string,
        casterClass: string,
        spellLevel: string | number,
        slotIndex: number,
        spellName: string,
        isSpontaneous: boolean
    ): AdapterResult {
        return this.applyMutation(docId, {
            type: 'MarkSpellAsCast',
            casterClass,
            spellLevel,
            slotIndex,
            spellName,
            isSpontaneous
        });
    }

    private markSpellAsCastInGDoc(
        docId: string,
        casterClass: string,
        spellLevel: string | number,
        slotIndex: number,
        spellName: string,
        isSpontaneous: boolean
    ): AdapterResult {
        try {
            return MutateDoc(docId, () => {
                const listItem = GetSpellListItem(docId, casterClass, spellLevel, slotIndex) as GoogleAppsScript.Document.ListItem;
                if (!listItem) {
                    return { success: false, error: `Could not find spell slot for ${casterClass} level ${spellLevel} at index ${slotIndex}` };
                }

                const textElement = listItem.editAsText();

                if (!isSpontaneous && !normalizeQuotes(textElement.getText()).includes(normalizeQuotes(spellName))) {
                    console.warn(`Warning: Marking spell as cast, but slot text (${textElement.getText()}) doesn't match expected spell (${spellName})`);
                }

                textElement.setStrikethrough(true);
                return { success: true };
            });
        } catch (e) {
            return { success: false, error: (e as Error).toString() };
        }
    }

    SetPreparedSpell(
        docId: string,
        casterClass: string,
        spellLevel: string | number,
        slotIndex: number,
        spellName: string
    ): AdapterResult {
        return this.applyMutation(docId, {
            type: 'SetPreparedSpell',
            casterClass,
            spellLevel,
            slotIndex,
            spellName
        });
    }

    private setPreparedSpellInGDoc(
        docId: string,
        casterClass: string,
        spellLevel: string | number,
        slotIndex: number,
        spellName: string
    ): AdapterResult {
        try {
            return MutateDoc(docId, () => {
                const listItem = GetSpellListItem(docId, casterClass, spellLevel, slotIndex) as GoogleAppsScript.Document.ListItem;
                if (!listItem) {
                    return { success: false, error: `Could not find spell slot for ${casterClass} level ${spellLevel} at index ${slotIndex}` };
                }

                listItem.editAsText().setText(spellName);
                return { success: true };
            });
        } catch (e) {
            return { success: false, error: (e as Error).toString() };
        }
    }

    DecrementSpontaneousSlots(docId: string, casterClass: string, spellLevel: string | number): AdapterResult {
        return this.applyMutation(docId, {
            type: 'DecrementSpontaneousSlots',
            casterClass,
            spellLevel
        });
    }

    ReplenishPreparedSpells(docId: string, casterClass: string): AdapterResult {
        return this.applyMutation(docId, { type: 'ReplenishPreparedSpells', casterClass });
    }

    ReplenishSpontaneousSlots(docId: string, casterClass: string): AdapterResult {
        return this.applyMutation(docId, { type: 'ReplenishSpontaneousSlots', casterClass });
    }

    GetCharacterLines(docId: string, forceRefresh = false): string[] {
        return resolveCharacterLinesWithCache(
            docId,
            {
                cache: getRtdbCharacterCache(),
                readLinesFromGDoc: ParseGDocToRawLines,
                getGDocModifiedTime: GetGDocModifiedTime,
                consumeInSessionMutationFlag: ConsumeDocMutatedFlag,
                flushPendingOps: (id) => this.FlushPendingSync(id)
            },
            { forceRefresh }
        );
    }

    GetPartyData(partyName: string, currentDocId: string): PartyData {
        return GetPartyMembersFromGDoc(partyName, currentDocId);
    }

    MoveItem(docId: string, itemName: string, fromSection: string, toSection: string): AdapterResult {
        return this.applyMutation(docId, { type: 'MoveItem', itemName, fromSection, toSection });
    }

    ConsumeItem(docId: string, itemName: string, sectionName: string): AdapterResult & { removedLineText?: string } {
        return this.applyMutation(docId, { type: 'ConsumeItem', itemName, sectionName });
    }

    PostRollToRolz(room: string, text: string, from: string): string | null {
        const url = 'https://rolz.org/api/post';
        const payload = {
            room: room,
            text: text,
            from: from
        };
        const options = {
            method: 'post' as const,
            payload: payload,
            muteHttpExceptions: true
        };
        try {
            const response = UrlFetchApp.fetch(url, options);
            return response.getContentText();
        } catch (e) {
            console.error('Rolz API fetch failed:', e);
            return null;
        }
    }

    PushPartyMemberStatus(partyName: string, targetMember: string, payload: any): AdapterResult {
        const dbLink = sanitizeDbLink(GetScriptProperty('DB_LINK'));
        if (!dbLink) {
            console.warn('[PartySync] Cannot push status to party members: DB_LINK not configured');
            return { success: false, error: 'DB_LINK not configured' };
        }
        const url = `${dbLink}/parties/${encodeURIComponent(partyName)}/members/${encodeURIComponent(targetMember)}/statuses.json`;
        try {
            const response = UrlFetchApp.fetch(url, {
                method: 'post',
                contentType: 'application/json',
                payload: JSON.stringify(payload),
                muteHttpExceptions: true
            });
            const code = response.getResponseCode();
            if (code >= 200 && code < 300) {
                return { success: true };
            }
            return { success: false, error: `Firebase RTDB responded with HTTP ${code}: ${response.getContentText()}` };
        } catch (e) {
            console.error('Firebase RTDB push failed:', e);
            return { success: false, error: (e as Error).toString() };
        }
    }

    UpdateManeuverStates(docId: string, updates: Record<string, ManeuverStateUpdate>): AdapterResult {
        return this.applyMutation(docId, { type: 'UpdateManeuverStates', updates });
    }

    private updateManeuverStatesInGDoc(docId: string, updates: Record<string, ManeuverStateUpdate>): AdapterResult {
        const normalizedUpdates = new Map<string, ManeuverStateUpdate>();
        Object.entries(updates).forEach(([name, state]) => {
            normalizedUpdates.set(name.trim().toLowerCase(), state);
        });
        if (normalizedUpdates.size === 0) return { success: true };

        try {
            return MutateDoc(docId, (doc) => {
                const body = doc.getBody();
                let inManeuverSection = false;
                const numChildren = body.getNumChildren();
                for (let i = 0; i < numChildren; i++) {
                    const child = body.getChild(i);
                    const type = child.getType();
                    if (type !== DocumentApp.ElementType.PARAGRAPH && type !== DocumentApp.ElementType.LIST_ITEM) {
                        continue;
                    }
                    const textElem = type === DocumentApp.ElementType.PARAGRAPH ? child.asParagraph() : child.asListItem();
                    const rawText = textElem.getText();
                    const trimmed = rawText.trim();

                    if (IsSectionLine(trimmed)) {
                        inManeuverSection =
                            trimmed.startsWith('Stances and Maneuvers') ||
                            trimmed.startsWith('Readied Maneuvers') ||
                            trimmed.startsWith('Maneuvers');
                        continue;
                    }
                    if (!inManeuverSection || !trimmed) continue;

                    const parsed = ExtractManeuverFromLine(rawText, false);
                    if (!parsed || parsed.type === 'Stance') continue;

                    const targetState = normalizedUpdates.get(parsed.name.toLowerCase());
                    if (targetState) {
                        const edit = ComputeManeuverPrefixEdit(rawText, targetState);
                        if (edit.changed) {
                            const textObj = textElem.editAsText();
                            if (edit.deleteStart >= 0 && edit.deleteEndInclusive >= edit.deleteStart) {
                                textObj.deleteText(edit.deleteStart, edit.deleteEndInclusive);
                            }
                            if (edit.insertText) {
                                textObj.insertText(edit.insertIndex, edit.insertText);
                            }
                        }
                    }
                }
                return { success: true };
            });
        } catch (e) {
            return { success: false, error: (e as Error).toString() };
        }
    }
}
