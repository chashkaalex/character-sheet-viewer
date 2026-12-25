import * as fs from 'fs';
import { QueuedDocOpPayload } from '../../db/character_cache_types';
import { DocumentAdapter } from '../../server/character/document_adapter';
import {
    applyDocOpToLines,
    decrementOrRemoveLine,
    LineMutationResult
} from '../../server/character/line_mutations';
import { ManeuverStateUpdate } from '../../server/character/maneuvers';
import type { ApplyLevelUpPayload } from '../../server/character/level_up';
import { AdapterResult } from '../../server/character/common_types';
import { CharacterSession } from '../../server/character/character_session';

function hashString(str: string): number {
    let hash = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
        hash ^= str.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193);
    }
    return hash >>> 0;
}

/**
 * Local file system implementation of the DocumentAdapter.
 * Manipulates a local .txt file using docId as the absolute file path,
 * delegating all line mutations to the shared pure line-mutation engine.
 */
export class LocalAdapter extends DocumentAdapter {
    private fileHashes = new Map<string, number>();

    EnsureSessionCurrent(docId: string): void {
        if (!fs.existsSync(docId)) {
            this.fileHashes.delete(docId);
            CharacterSession.reset(docId);
            return;
        }
        const content = fs.readFileSync(docId, 'utf8').replace(/\r\n/g, '\n');
        const currentHash = hashString(content);
        const prevHash = this.fileHashes.get(docId);
        if (prevHash !== undefined && prevHash !== currentHash) {
            CharacterSession.reset(docId);
        }
        this.fileHashes.set(docId, currentHash);
    }

    _readLines(filePath: string): string[] | null {
        if (!fs.existsSync(filePath)) return null;
        return fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
    }

    _writeLines(filePath: string, lines: string[]): void {
        const content = lines.join('\n');
        fs.writeFileSync(filePath, content);
        this.fileHashes.set(filePath, hashString(content));
        CharacterSession.reset(filePath);
    }

    private _applyOp(docId: string, op: QueuedDocOpPayload): LineMutationResult {
        const lines = this._readLines(docId);
        if (!lines) {
            return { success: false, error: 'File not found', lines: [] };
        }
        const res = applyDocOpToLines(lines, op);
        if (res.success && res.changed !== false) {
            this._writeLines(docId, res.lines);
        }
        return res;
    }

    UpdateHp(docId: string, newHp: number): AdapterResult {
        const { success, error } = this._applyOp(docId, { type: 'UpdateHp', newHp });
        return { success, error };
    }

    UpdateXp(docId: string, newXp: number, logLine?: string): AdapterResult {
        const { success, error } = this._applyOp(docId, {
            type: 'UpdateXp',
            newXp,
            ...(logLine ? { logLine } : {})
        });
        return { success, error };
    }

    ApplyLevelUp(docId: string, payload: ApplyLevelUpPayload): AdapterResult {
        const { success, error } = this._applyOp(docId, {
            type: 'ApplyLevelUp',
            payload
        });
        return { success, error };
    }

    AddStatus(docId: string, statusLine: string): AdapterResult {
        const { success, error } = this._applyOp(docId, { type: 'AddStatus', statusLine });
        return { success, error };
    }

    RemoveStatus(docId: string, statusLine: string): AdapterResult {
        const { success, error } = this._applyOp(docId, { type: 'RemoveStatus', statusLine });
        return { success, error };
    }

    RemoveAllStatuses(docId: string): AdapterResult {
        const { success, error } = this._applyOp(docId, { type: 'RemoveAllStatuses' });
        return { success, error };
    }

    MarkSpellAsCast(
        docId: string,
        casterClass: string,
        spellLevel: string | number,
        slotIndex: number,
        spellName: string,
        isSpontaneous: boolean
    ): AdapterResult {
        const { success, error } = this._applyOp(docId, {
            type: 'MarkSpellAsCast',
            casterClass,
            spellLevel,
            slotIndex,
            spellName,
            isSpontaneous
        });
        return { success, error };
    }

    DecrementSpontaneousSlots(docId: string, casterClass: string, spellLevel: string | number): AdapterResult {
        const { success, error } = this._applyOp(docId, {
            type: 'DecrementSpontaneousSlots',
            casterClass,
            spellLevel
        });
        return { success, error };
    }

    SetPreparedSpell(
        docId: string,
        casterClass: string,
        spellLevel: string | number,
        slotIndex: number,
        spellName: string
    ): AdapterResult {
        const { success, error } = this._applyOp(docId, {
            type: 'SetPreparedSpell',
            casterClass,
            spellLevel,
            slotIndex,
            spellName
        });
        return { success, error };
    }

    ReplenishPreparedSpells(docId: string, casterClass: string): AdapterResult {
        const { success, error } = this._applyOp(docId, {
            type: 'ReplenishPreparedSpells',
            casterClass
        });
        return { success, error };
    }

    ReplenishSpontaneousSlots(docId: string, casterClass: string): AdapterResult {
        const { success, error } = this._applyOp(docId, {
            type: 'ReplenishSpontaneousSlots',
            casterClass
        });
        return { success, error };
    }

    GetCharacterLines(docId: string): string[] {
        return this._readLines(docId) || [];
    }

    GetPartyData(
        partyName: string,
        _currentDocId: string
    ): { memberNames: string[]; quickStatuses: string[]; partyNickname?: string | null } {
        if (partyName === 'TeamD20_T&E') {
            let nickname = 'Thror';
            const lowerDocId = _currentDocId.toLowerCase();
            if (lowerDocId.includes('bess')) nickname = 'Bess';
            else if (lowerDocId.includes('dein')) nickname = 'Dein';
            else if (lowerDocId.includes('morty')) nickname = 'Morty';

            return {
                memberNames: ['thror_test', 'bess_test', 'Thror', 'Bess', 'Dein'],
                quickStatuses: ['Thror is preparing spells', 'Bess is ready'],
                partyNickname: nickname
            };
        }
        return { memberNames: [], quickStatuses: [], partyNickname: null };
    }

    MoveItem(docId: string, itemName: string, fromSection: string, toSection: string): AdapterResult {
        const { success, error } = this._applyOp(docId, {
            type: 'MoveItem',
            itemName,
            fromSection,
            toSection
        });
        return { success, error };
    }

    ConsumeItem(docId: string, itemName: string, sectionName: string): AdapterResult & { removedLineText?: string } {
        const { success, error, removedLineText } = this._applyOp(docId, {
            type: 'ConsumeItem',
            itemName,
            sectionName
        });
        return { success, error, removedLineText };
    }

    PostRollToRolz(room: string, text: string, from: string): string | null {
        const url = 'https://rolz.org/api/post';
        try {
            // @ts-ignore
            const { spawnSync } = require('child_process');
            const payload = `room=${encodeURIComponent(room)}&text=${encodeURIComponent(text)}&from=${encodeURIComponent(from)}`;
            const result = spawnSync('curl', ['-s', '-X', 'POST', '-d', payload, url], { encoding: 'utf8' });
            if (result.status !== 0) {
                console.error('Curl execution failed:', result.stderr);
                return null;
            }
            return result.stdout;
        } catch (e) {
            console.error('Rolz API local curl failed:', e);
            return null;
        }
    }

    public pushedPartyStatuses: Array<{ dbLink: string; partyName: string; targetMember: string; payload: any }> = [];

    PushPartyMemberStatus(partyName: string, targetMember: string, payload: any): AdapterResult {
        this.pushedPartyStatuses.push({
            dbLink: 'https://local-test-db.firebaseio.com',
            partyName,
            targetMember,
            payload
        });
        return { success: true };
    }

    UpdateManeuverStates(docId: string, updates: Record<string, ManeuverStateUpdate>): AdapterResult {
        const { success, error } = this._applyOp(docId, {
            type: 'UpdateManeuverStates',
            updates
        });
        return { success, error };
    }
}

export { decrementOrRemoveLine };
export const adapter = new LocalAdapter();
