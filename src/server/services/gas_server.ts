import {
    SetPinnedSpecialAttack,
    SetSkillFilterPreference,
    SetSpellLayoutPreference,
    SetQuickActionsPreference
} from '../character/character_preferences';
import { CharacterError } from '../character/character';
import { recordUserLog } from './gsheet_logger';
import { CharacterRep } from '../character/character_rep';
import { APP_VERSION } from '../character/version';
import { adapter } from '../character/adapter_selector';
import { getRollService } from './roll_service';
import {
    GetCharacterByDocId,
    GetCharacterRepByDocId,
    UpdateHp,
    UpdateXp,
    GetLevelUpOptions,
    LevelUpCharacter,
    AddStatusToCharacter,
    RemoveStatusFromCharacter,
    RemoveAllStatusesFromCharacter,
    OnRoundsElapsed,
    OnPrepareSpell,
    OnCastSpell,
    OnReplenishClassSpellSlots,
    OnLongRest,
    OnStartCombat,
    OnEndCombat,
    OnToggleReadyManeuver,
    OnUseManeuver,
    OnRecoverManeuvers,
    OnUseAction,
    OnMoveAction,
    OnUseNumberAction,
    MoveInventoryItem,
    UsePotion
} from '../character/character_manipulation';

const LOG_DEBUG = false;

/**
 * Main entry point for the web app.
 */
export function doGet(e: GoogleAppsScript.Events.DoGet): GoogleAppsScript.HTML.HtmlOutput | string {
    Logger.log('doGet called with parameters: ' + JSON.stringify(e ? e.parameter : 'null'));

    if (LOG_DEBUG) {
        recordUserLog('doGet', 'Web App initial load started.', 'INFO');
    }

    const userEmail = getConnectedUserEmail();
    const allowedUsers = getAllowedUsers();

    if (!allowedUsers.includes(userEmail)) {
        const template = HtmlService.createTemplateFromFile('client/html/unauthorized');
        // @ts-ignore
        template.userEmail = userEmail;
        return template.evaluate().addMetaTag('viewport', 'width=device-width, initial-scale=1');
    }

    const characterId = e && e.parameter ? (e.parameter.id || e.parameter.docId) : null;
    Logger.log('Extracted characterId: ' + characterId);

    let title = 'Character Sheet Viewer';
    let characterPayload: CharacterRep | null = null;

    if (characterId) {
        try {
            const characterRep = GetCharacterRepByDocId(characterId);
            if (!(characterRep instanceof CharacterError)) {
                title = characterRep.name;
                characterPayload = characterRep;
                Logger.log('Found character name for title: ' + title);
            } else {
                Logger.log('CharacterError found while setting title: ' + characterRep.errorMessage);
            }
        } catch (err) {
            Logger.log('Error fetching character for title: ' + (err as Error).message);
        }
    }

    Logger.log('Final title set to: ' + title);

    try {
        const template = HtmlService.createTemplateFromFile('client/html/main');
        // @ts-ignore
        template.scriptUrl = ScriptApp.getService().getUrl();
        // @ts-ignore
        template.hasId = !!characterId;
        // @ts-ignore
        template.characterId = characterId || '';
        // @ts-ignore
        template.characterPayload = characterPayload ? JSON.stringify(characterPayload) : 'null';
        return template.evaluate()
            .setTitle(title)
            .addMetaTag('viewport', 'width=device-width, initial-scale=1');
    } catch (error) {
        Logger.log('ERROR in rendering: ' + (error as Error).message);
        return 'ERROR: Could not render page. ' + (error as Error).message;
    }
}

/**
 * Retrieves the list of allowed users from Script Properties and parses it into an array.
 * @returns {string[]} An array of allowed user email addresses.
 */
function getAllowedUsers(): string[] {
    const SCRIPT_PROPS = PropertiesService.getScriptProperties();
    const KEY = 'ALLOWED_USERS_LIST';

    const allowedUsersString = SCRIPT_PROPS.getProperty(KEY);

    if (!allowedUsersString) {
        Logger.log('Error: ALLOWED_USERS_LIST property not found.');
        return [];
    }

    try {
        const allowedUsersArray = JSON.parse(allowedUsersString);
        return allowedUsersArray;
    } catch (e) {
        Logger.log('Error parsing ALLOWED_USERS_LIST: ' + (e as Error).message);
        return [];
    }
}

function getConnectedUserEmail(): string {
    let userEmail = Session.getActiveUser().getEmail();
    Logger.log('Connected user email: ' + userEmail);
    if (userEmail == '') {
        userEmail = Session.getEffectiveUser().getEmail();
        Logger.log('Effective user email: ' + userEmail);
    }
    return userEmail;
}

/**
 * Helper for including HTML files in templates.
 */
export function include(filename: string): string {
    return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

export function GetAppVersion(): string {
    return APP_VERSION;
}

function PostRollToRolz(room: string, text: string, from: string): string {
    const result = getRollService().roll({ room, text, from });
    return JSON.stringify(result || { provider: 'local', usedFallback: true, message: { content: { items: [] } } });
}

function FlushPendingSync(docId: string): { success: boolean; flushedCount: number; error?: string } {
    const res = adapter.FlushPendingSync(docId);
    return {
        success: res.success,
        flushedCount: res.flushedCount ?? 0,
        ...(res.error !== undefined ? { error: res.error } : {})
    };
}

// Re-export character manipulation functions for GAS global scope
export {
    GetCharacterByDocId,
    GetCharacterRepByDocId,
    FlushPendingSync,
    UpdateHp,
    UpdateXp,
    GetLevelUpOptions,
    LevelUpCharacter,
    AddStatusToCharacter,
    RemoveStatusFromCharacter,
    RemoveAllStatusesFromCharacter,
    OnRoundsElapsed,
    OnPrepareSpell,
    OnCastSpell,
    OnReplenishClassSpellSlots,
    OnLongRest,
    OnStartCombat,
    OnEndCombat,
    OnToggleReadyManeuver,
    OnUseManeuver,
    OnRecoverManeuvers,
    OnUseAction,
    OnMoveAction,
    OnUseNumberAction,
    PostRollToRolz,
    MoveInventoryItem,
    UsePotion,
    SetPinnedSpecialAttack,
    SetSkillFilterPreference,
    SetSpellLayoutPreference,
    SetQuickActionsPreference
};

