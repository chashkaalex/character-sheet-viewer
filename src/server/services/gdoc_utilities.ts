import {
    GetFirstNumberFromALine,
    GetLineThatContainsOneOfTheseTokens,
    GetParenthesesContent,
    NON_STANDARD_LINE_BREAKS,
    hasNonStandardLineBreak,
    splitLines
} from '../character/parser_utils';
import { SECTION_NAMES, IsSectionLine, ParsePreparedSpellsStructure } from '../character/parsers/doc_parser';
import { AdapterResult } from '../character/common_types';
import type { ApplyLevelUpPayload, PreparedSpellSlotTarget } from '../character/level_up';
import { ClassesData } from '../classes_data/classes_general_data';
import { CharacterSession } from '../character/character_session';

class DocSessionManager {
    private docs = new Map<string, GoogleAppsScript.Document.Document>();
    private mutatedDocs = new Set<string>();
    private lastOpenByIdRef: unknown = null;

    public ensureCurrent(): void {
        const currentRef = typeof DocumentApp !== 'undefined' ? DocumentApp.openById : null;
        if (currentRef !== this.lastOpenByIdRef) {
            if (this.lastOpenByIdRef !== null) {
                this.docs.clear();
                this.mutatedDocs.clear();
                CharacterSession.reset();
            }
            this.lastOpenByIdRef = currentRef;
        }
    }

    public get(docId: string): GoogleAppsScript.Document.Document {
        this.ensureCurrent();
        let doc = this.docs.get(docId);
        if (!doc) {
            doc = DocumentApp.openById(docId);
            this.docs.set(docId, doc);
        }
        return doc;
    }

    public markMutated(docId: string): void {
        this.mutatedDocs.add(docId);
    }

    public consumeMutated(docId: string): boolean {
        if (this.mutatedDocs.has(docId)) {
            this.mutatedDocs.delete(docId);
            return true;
        }
        return false;
    }

    public reset(docId?: string): void {
        if (docId !== undefined) {
            this.docs.delete(docId);
            this.mutatedDocs.delete(docId);
        } else {
            this.docs.clear();
            this.mutatedDocs.clear();
            this.lastOpenByIdRef = null;
        }
    }
}

const DocSession = new DocSessionManager();

export function EnsureDocSessionCurrent(): void {
    DocSession.ensureCurrent();
}

export function ResetDocSession(docId?: string): void {
    DocSession.reset(docId);
}

/**
 * Explicitly saves and closes an open DocumentApp instance in DocSession so buffered edits
 * commit immediately to Google Drive before reading Drive metadata timestamps.
 */
export function SaveAndCloseDoc(docId: string): void {
    const doc = DocSession['docs'].get(docId);
    if (doc && typeof doc.saveAndClose === 'function') {
        try {
            doc.saveAndClose();
        } catch (e) {
            console.warn(`[GDocUtilities] saveAndClose failed for ${docId}:`, e);
        }
    }
    DocSession.reset(docId);
}

export function ConsumeDocMutatedFlag(docId: string): boolean {
    return DocSession.consumeMutated(docId);
}

/**
 * Retrieves the ISO modified timestamp of a Google Doc from Google Drive metadata.
 * Returns null if DriveApp is unavailable (e.g. local Node tests) or on failure.
 */
export function GetGDocModifiedTime(docId: string): string | null {
    if (typeof DriveApp === 'undefined' || !docId) {
        return null;
    }
    try {
        const lastUpdated = DriveApp.getFileById(docId).getLastUpdated();
        return lastUpdated ? lastUpdated.toISOString() : null;
    } catch (e) {
        console.warn(`[GDocUtilities] Failed to read Drive modified time for ${docId}:`, e);
        return null;
    }
}

export function ReadDoc<T>(
    docId: string,
    fn: (doc: GoogleAppsScript.Document.Document) => T
): T {
    const doc = DocSession.get(docId);
    return fn(doc);
}

export function MutateDoc<T>(
    docId: string,
    fn: (doc: GoogleAppsScript.Document.Document) => T
): T {
    const doc = DocSession.get(docId);
    try {
        return fn(doc);
    } finally {
        DocSession.markMutated(docId);
        CharacterSession.reset(docId);
    }
}

class ParagraphResult {
    public success: boolean;
    public paragraph: GoogleAppsScript.Document.Paragraph | null;
    public error: string | null;

    constructor(success: boolean, paragraph: GoogleAppsScript.Document.Paragraph | null = null, error: string | null = null) {
        this.success = success;
        this.paragraph = paragraph;
        this.error = error;
    }
}

/**
 * Gets the paragraph object that contains the specified text
 * @param doc The Google Doc object.
 * @param searchText The text to search for
 * @returns Object containing paragraph info or error
 */
function GetParagraphThatContainsText(doc: GoogleAppsScript.Document.Document, searchText: string): ParagraphResult {
    const paragraphs = doc.getBody().getParagraphs();

    // Find the paragraph containing the search text
    const targetParagraphIndex = paragraphs.findIndex(paragraph => paragraph.getText().includes(searchText));

    if (targetParagraphIndex === -1) {
        return new ParagraphResult(false, null, `Text '${searchText}' not found in document`);
    }

    return new ParagraphResult(true, paragraphs[targetParagraphIndex]);
}

/**
 * Updates a specific property in a Google Doc while preserving formatting
 * property value is expected to be the first number encountered after the property name
 * @param docId The Google Doc ID
 * @param propertyName The property to update (e.g., "HP", "AC")
 * @param newValue The new value for the property
 * @returns Result object with success status and message
 */
export function UpdateProperty(docId: string, propertyName: string, newValue: string | number): AdapterResult {
    try {
        return MutateDoc(docId, doc => {
            // Get the paragraph that contains the property
            const paragraphResult = GetParagraphThatContainsText(doc, propertyName);
            if (!paragraphResult.success) {
                return { success: false, error: paragraphResult.error || 'Unknown error' };
            }

            const paragraph = paragraphResult.paragraph!;
            const paragraphText = paragraph.editAsText();
            const targetLine = paragraph.getText();

            // Find the position of the property name in the line
            const propertyStartIndex = targetLine.indexOf(propertyName);

            // Get the substring after the property name
            const afterProperty = targetLine.substring(propertyStartIndex + propertyName.length);

            // Find the first number (including optional negative sign) after the property name
            const numberMatch = afterProperty.match(/(-?\d+)/);
            if (!numberMatch) {
                return {
                    success: false,
                    error: `No number found after property '${propertyName}' in line`
                };
            }

            // Calculate the position of the number in the original line
            const propertyValueStartIndex = propertyStartIndex + propertyName.length + (numberMatch.index || 0);

            // record attributes
            const attributes = paragraphText.getAttributes(propertyValueStartIndex);
            const fcolor = paragraphText.getForegroundColor(propertyValueStartIndex);

            const propertyEndIndex = propertyStartIndex + propertyName.length + (numberMatch.index || 0) + numberMatch[0].length;
            const updatedText = targetLine.substring(propertyStartIndex, propertyValueStartIndex) + newValue.toString();

            // Update the specific text range while preserving formatting
            paragraphText.replaceText(targetLine.substring(propertyStartIndex, propertyEndIndex), updatedText);

            // restore attributes
            paragraphText.setAttributes(propertyValueStartIndex, propertyValueStartIndex + newValue.toString().length - 1, attributes);
            paragraphText.setForegroundColor(propertyValueStartIndex, propertyValueStartIndex + newValue.toString().length - 1, fcolor);

            return {
                success: true,
                message: `Successfully updated ${propertyName} to ${newValue}`
            };
        });
    } catch (error) {
        console.error('Error updating property:', error);
        return {
            success: false,
            error: (error as Error).toString()
        };
    }
}

/**
 * Adds a single line to a section in a Google Doc
 * @param docId The Google Doc ID
 * @param sectionName The section name to add to (e.g., "Statuses")
 * @param newLine The single line to add to the section
 * @returns Result object with success status and message
 */
export function UpdateSection(docId: string, sectionName: string, newLine: string): AdapterResult {
    try {
        return MutateDoc(docId, doc => {
            const body = doc.getBody();
            const paragraphs = body.getParagraphs();

            // Find the section start
            const sectionStartIndex = paragraphs.findIndex(paragraph =>
                paragraph.getText().includes(sectionName)
            );

            if (sectionStartIndex === -1) {
                return {
                    success: false,
                    error: `Section '${sectionName}' not found in document`
                };
            }

            // Find the section end (next section or end of document)
            let sectionEndIndex = sectionStartIndex + 1;
            while (sectionEndIndex < paragraphs.length &&
                !SECTION_NAMES.some(name => paragraphs[sectionEndIndex].getText().includes(name))) {
                sectionEndIndex++;
            }

            // Insert the new line at the end of the section
            body.insertParagraph(sectionEndIndex, newLine);

            return {
                success: true,
                message: `Successfully added line to ${sectionName} section`
            };
        });
    } catch (error) {
        console.error('Error updating section:', error);
        return {
            success: false,
            error: (error as Error).toString()
        };
    }
}

/**
 * Removes a specific line from a section in a Google Doc
 * @param docId The Google Doc ID
 * @param sectionName The section name to remove from (e.g., "Statuses")
 * @param lineToRemove The exact line text to remove
 * @returns Result object with success status and message
 */
export function RemoveLineFromSection(docId: string, sectionName: string, lineToRemove: string): AdapterResult {
    try {
        return MutateDoc(docId, doc => {
            const body = doc.getBody();
            const paragraphs = body.getParagraphs();

            // Find the section start
            const sectionStartIndex = paragraphs.findIndex(paragraph =>
                paragraph.getText().includes(sectionName)
            );

            if (sectionStartIndex === -1) {
                return {
                    success: false,
                    error: `Section '${sectionName}' not found in document`
                };
            }

            // Find the section end (next section or end of document)
            let sectionEndIndex = sectionStartIndex + 1;
            while (sectionEndIndex < paragraphs.length &&
                !SECTION_NAMES.some(name => paragraphs[sectionEndIndex].getText().includes(name))) {
                sectionEndIndex++;
            }

            // Find the specific line to remove within the section
            const trimmedLine = lineToRemove.trim();
            const baseName = trimmedLine.replace(/\s+[+-]\d+$/, '').trim();
            const escapedBase = baseName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const statusPattern = sectionName === 'Statuses' ? new RegExp(`^\\s*${escapedBase}(\\s+[+-]\\d+)?\\s*:`, 'i') : null;

            let lineToRemoveIndex = -1;
            for (let i = sectionStartIndex + 1; i < sectionEndIndex; i++) {
                const pText = paragraphs[i].getText();
                if ((statusPattern && statusPattern.test(pText)) || pText.includes(lineToRemove) || pText.trim() === trimmedLine) {
                    lineToRemoveIndex = i;
                    break;
                }
            }

            if (lineToRemoveIndex === -1) {
                return {
                    success: false,
                    error: `Line '${lineToRemove}' not found in ${sectionName} section`
                };
            }

            // Remove the specific line
            paragraphs[lineToRemoveIndex].removeFromParent();

            return {
                success: true,
                message: `Successfully removed line from ${sectionName} section`
            };
        });
    } catch (error) {
        console.error('Error removing line from section:', error);
        return {
            success: false,
            error: (error as Error).toString()
        };
    }
}

/**
 * Removes all non-empty lines from a section in a Google Doc in a single pass
 * @param docId The Google Doc ID
 * @param sectionName The section name to clear (e.g., "Statuses")
 * @returns Result object with success status and message
 */
export function ClearSection(docId: string, sectionName: string): AdapterResult {
    try {
        return MutateDoc(docId, doc => {
            const body = doc.getBody();
            const paragraphs = body.getParagraphs();

            const sectionStartIndex = paragraphs.findIndex(paragraph =>
                paragraph.getText().includes(sectionName)
            );

            if (sectionStartIndex === -1) {
                return {
                    success: false,
                    error: `Section '${sectionName}' not found in document`
                };
            }

            let sectionEndIndex = sectionStartIndex + 1;
            while (sectionEndIndex < paragraphs.length &&
                !SECTION_NAMES.some(name => paragraphs[sectionEndIndex].getText().includes(name))) {
                sectionEndIndex++;
            }

            for (let i = sectionEndIndex - 1; i > sectionStartIndex; i--) {
                if (paragraphs[i].getText().trim() !== '') {
                    paragraphs[i].removeFromParent();
                }
            }

            return {
                success: true,
                message: `Successfully cleared ${sectionName} section`
            };
        });
    } catch (error) {
        console.error('Error clearing section:', error);
        return {
            success: false,
            error: (error as Error).toString()
        };
    }
}

/**
 * Parses a Google Doc to raw lines including styles like:
 * - list items being strikethrough (for spells state)
 * @param docId The Google Doc ID
 * @returns Array of raw lines
 */
export function ParseGDocToRawLines(docId: string): string[] {
    return ReadDoc(docId, initialDoc => {
        let doc = initialDoc;
        let body = doc.getBody();
        if (hasNonStandardLineBreak(body.getText())) {
            doc.saveAndClose();
            ResetDocSession(docId);
            try {
                ReplaceSoftWithHardReturns(docId);
            } catch (e) {
                console.warn(`[GDocUtilities] ReplaceSoftWithHardReturns failed for ${docId}:`, e);
            }
            doc = ReadDoc(docId, d => d);
            body = doc.getBody();
        }
        const paragraphs = body.getParagraphs();

        const rawLines: string[] = [];
        paragraphs.forEach(paragraph => {
            // if it is a list item, get the text and strikethrough
            const rawText = paragraph.getText();
            if (paragraph.getType() === DocumentApp.ElementType.LIST_ITEM) {
                const listItem = paragraph.asListItem();
                if (rawText.trim() === '') {
                    rawLines.push('[o]');
                    return;
                }
                const isStruck = listItem.editAsText().isStrikethrough(0); // check if the first character is strikethrough
                splitLines(rawText)
                    .map(part => part.trim())
                    .filter(Boolean)
                    .forEach(part => rawLines.push(isStruck ? '[x]' + part : part));
                return;
            }
            splitLines(rawText)
                .map(part => part.trim())
                .filter(Boolean)
                .forEach(part => rawLines.push(part));
        });
        return rawLines;
    });
}

export function ReplaceSoftWithHardReturns(docId: string): void {
    // Use the advanced Docs service to perform a single batch update replacing all non-standard line breaks
    const requests = NON_STANDARD_LINE_BREAKS.map(ch => ({
        replaceAllText: {
            replaceText: '\n', // This will be interpreted as a hard return
            containsText: {
                text: ch,
                matchCase: true
            }
        }
    }));

    // Execute the request
    // @ts-ignore - Docs is a global available via advanced services
    Docs.Documents.batchUpdate({ requests: requests }, docId);
}

/**
 * Extracts list items from a Google Document
 * @param doc The Google Document object
 * @param sectionName The section name text
 * @returns Array of list item data
 */
export function ExtractListItemsArray(doc: GoogleAppsScript.Document.Document, sectionName: string): GoogleAppsScript.Document.ListItem[] {
    const body = doc.getBody();
    const listItems: GoogleAppsScript.Document.ListItem[] = [];
    let startParsing = false;

    for (let i = 0; i < body.getNumChildren(); i++) {
        const element = body.getChild(i);
        const type = element.getType();

        let elementText = '';

        try {
            if (type === DocumentApp.ElementType.PARAGRAPH || type === DocumentApp.ElementType.LIST_ITEM) {
                const textElement = element as GoogleAppsScript.Document.Paragraph | GoogleAppsScript.Document.ListItem;
                elementText = textElement.getText().trim();
            }
        } catch (e) {
            // Ignore complex elements
        }

        if (startParsing && IsSectionLine(elementText) && !elementText.startsWith(sectionName)) {
            startParsing = false;
            break;
        }

        if (elementText.startsWith(sectionName)) {
            startParsing = true;
            continue;
        }

        if (startParsing) {
            if (type === DocumentApp.ElementType.LIST_ITEM) {
                const listItem = element.asListItem();
                listItems.push(listItem);
            }
        }
    }

    return listItems;
}

/**
 * Gets a specific spell list item from a Google Document
 * @param docId The Google Document ID
 * @param casterClass The caster class name
 * @param spellLevel The spell level
 * @param slotIndex The slot index
 * @returns The spell list item or null
 */
export function GetSpellListItem(docId: string, casterClass: string, spellLevel: string | number, slotIndex: number): GoogleAppsScript.Document.ListItem | null {
    return ReadDoc(docId, doc => {
        // Get raw items with potentially method access if they are ListItems
        const listItems = ExtractListItemsArray(doc, 'Prepared Spells');

        const lines = ParseGDocToRawLines(docId);
        let domains: string[] = [];
        const domainLine = GetLineThatContainsOneOfTheseTokens(lines, ['Domain', 'domains']);
        if (domainLine) {
            domains = GetParenthesesContent(domainLine).split(',').map(domain => domain.trim());
        }

        // Convert listItems to object array
        const spellsItems = listItems.map(listItem => {
            const text = listItem.getText().trim();
            const isStruckThrough = text !== '' && listItem.editAsText().isStrikethrough(0);
            return {
                text: text,
                isStrikeThrough: isStruckThrough,
                listItem: listItem
            };
        });

        const preparedSpellsStructure = ParsePreparedSpellsStructure(spellsItems, domains, () => true);

        // Filter for the specific spell level
        // @ts-ignore
        const levelItems = preparedSpellsStructure[casterClass][spellLevel];
        if (!levelItems) return null;

        // Find the specific slot index
        const targetItem = levelItems[slotIndex];

        return targetItem ? targetItem.listItem || null : null;
    });
}

/**
 * Decrements a spontaneous spell slot count in a section
 * @param docId The Google Doc ID
 * @param sectionName The section name (e.g., "Spell Slots per day")
 * @param marker The marker to identify the line (e.g., "Level 1:")
 * @returns Result object with success status and message
 */
export function DecrementSpontaneousSlotsInGDoc(docId: string, sectionName: string, marker: string): AdapterResult {
    try {
        return MutateDoc(docId, doc => {
            const body = doc.getBody();
            const paragraphs = body.getParagraphs();

            // Find the section start
            const sectionStartIndex = paragraphs.findIndex(paragraph =>
                paragraph.getText().includes(sectionName)
            );

            if (sectionStartIndex === -1) {
                return {
                    success: false,
                    error: `Section '${sectionName}' not found in document`
                };
            }

            // Find the section end
            let sectionEndIndex = sectionStartIndex + 1;
            while (sectionEndIndex < paragraphs.length &&
                !SECTION_NAMES.some(name => paragraphs[sectionEndIndex].getText().includes(name))) {
                sectionEndIndex++;
            }

            // Find the specific line
            for (let i = sectionStartIndex; i < sectionEndIndex; i++) {
                const paragraph = paragraphs[i];
                const text = paragraph.getText();

                const isTargetLine = text.toLowerCase().startsWith(marker.toLowerCase());

                if (isTargetLine) {
                    const match = text.match(/(\d+)\/(\d+)/);
                    if (match) {
                        const remaining = parseInt(match[1]);
                        const total = parseInt(match[2]);
                        if (remaining > 0) {
                            const newText = text.replace(`${remaining}/${total}`, `${remaining - 1}/${total}`);
                            paragraph.setText(newText);
                            paragraph.editAsText().setStrikethrough(false);
                            return { success: true };
                        }
                        return { success: false, error: 'No slots remaining' };
                    }
                }
            }

            return {
                success: false,
                error: `Marker '${marker}' not found in ${sectionName} section`
            };
        });
    } catch (error) {
        console.error('Error decrementing spontaneous slots:', error);
        return {
            success: false,
            error: (error as Error).toString()
        };
    }
}

/**
 * Decrements a numerical property using the UpdateProperty formatting preservation logic.
 * @param docId The Google Doc ID
 * @param propertyName The property to decrement (e.g., "Songs per day:")
 * @returns Result object with success status and message
 */
export function DecrementPropertyWithUpdateProperty(docId: string, propertyName: string): AdapterResult {
    try {
        return MutateDoc(docId, doc => {
            const paragraphResult = GetParagraphThatContainsText(doc, propertyName);
            if (!paragraphResult.success) {
                return { success: false, error: paragraphResult.error || 'Unknown error' };
            }

            const paragraph = paragraphResult.paragraph!;
            const text = paragraph.getText();
            const propertyStartIndex = text.indexOf(propertyName);
            const afterProperty = text.substring(propertyStartIndex + propertyName.length);

            // Find the first number (including optional negative sign) after the property name
            const numberMatch = afterProperty.match(/(-?\d+)/);
            if (!numberMatch) {
                return {
                    success: false,
                    error: `No numeric value found to decrement for property '${propertyName}'`
                };
            }

            const currentValue = parseInt(numberMatch[1], 10);
            if (currentValue <= 0) {
                return {
                    success: false,
                    error: `Property '${propertyName}' is already zero.`
                };
            }

            // Defer to the existing UpdateProperty behavior to preserve formatting
            return UpdateProperty(docId, propertyName, currentValue - 1);
        });
    } catch (error) {
        console.error('Error decrementing property:', error);
        return {
            success: false,
            error: (error as Error).toString()
        };
    }
}

/**
 * Gets the members of a party from the Parties document
 * @param partyName The name of the party
 * @param currentDocId The calling character's doc ID for validation
 * @returns List of valid character names in the party
 */
export interface PartyData {
    memberNames: string[];
    quickStatuses: string[];
    partyNickname?: string | null;
}

const PARTY_SECTION_NAMES = ['Party Members', 'Quick Statuses', 'Events Log'] as const;

/**
 * Safely extracts a property from Google Apps Script PropertiesService.
 * Returns null if PropertiesService is not available (e.g. in local tests or node environment)
 * or if the property is not found.
 * @param propertyName - Key name in Script Properties
 * @returns The string value or null
 */
export function GetScriptProperty(propertyName: string): string | null {
    if (typeof PropertiesService === 'undefined') {
        return null;
    }
    try {
        return PropertiesService.getScriptProperties().getProperty(propertyName) ?? null;
    } catch {
        return null;
    }
}

/**
 * Gets the party members and quick statuses from the parties configuration Google Doc.
 * @param partyName - Name of the party (matches a tab in the doc)
 * @param currentDocId - Google Doc ID of the current character sheet
 * @returns Object with list of character names and list of status strings
 */
export function GetPartyMembersFromGDoc(partyName: string, currentDocId: string): PartyData {
    try {
        const partiesDocId = GetScriptProperty('PARTIES_DOC_ID');
        if (!partiesDocId) {
            console.error('PARTIES_DOC_ID not set in script properties');
            return { memberNames: [], quickStatuses: [], partyNickname: null };
        }
        return ReadDoc(partiesDocId, doc => {
            let targetTab: any = null;

            // Iterate through tabs to find the matching party name
            // @ts-ignore - getTabs is a newer feature in GAS DocumentApp
            for (const tab of doc.getTabs()) {
                if (tab.getTitle() === partyName) {
                    targetTab = tab;
                    break;
                }
            }

            if (!targetTab) {
                console.error(`Party "${partyName}" not found in Parties document`);
                return { memberNames: [], quickStatuses: [], partyNickname: null };
            }

            const body = targetTab.asDocumentTab().getBody();
            const text = body.getText();
            const lines = text.split(/\r?\n/).map(line => line.trim());

            const sectionLines: Record<string, string[]> = {};
            let currentSection: string | null = null;

            for (const line of lines) {
                if (PARTY_SECTION_NAMES.includes(line as any)) {
                    currentSection = line;
                    sectionLines[currentSection] = [];
                    continue;
                }

                if (currentSection && line !== '') {
                    sectionLines[currentSection].push(line);
                }
            }

            const memberLines = sectionLines['Party Members'] || [];
            const quickStatuses = sectionLines['Quick Statuses'] || [];

            let isMember = false;
            let partyNickname: string | null = null;
            const memberNames: string[] = [];

            // Format: "Character_Sheet_Name gdoc_id"
            for (const line of memberLines) {
                const parts = line.split(' ');
                if (parts.length < 2) continue; // skip malformed lines

                const docId = parts.pop(); // The last part is the docId
                const memberName = parts.join(' '); // Rejoin the rest as the name

                if (docId === currentDocId) {
                    isMember = true;
                    partyNickname = memberName;
                }
                memberNames.push(memberName);
            }

            if (!isMember) {
                console.error(`Validation failed: Current doc ID ${currentDocId} not found in party list for ${partyName}`);
                return { memberNames: [], quickStatuses: [], partyNickname: null };
            }

            return { memberNames, quickStatuses, partyNickname };
        });
    } catch (e) {
        console.error('Error fetching party members:', e);
        return { memberNames: [], quickStatuses: [], partyNickname: null };
    }
}

/**
 * Replenishes prepared spells (removes strikethroughs) in Google Doc.
 */
export function ReplenishPreparedSpellsInGDoc(docId: string, casterClass: string): AdapterResult {
    try {
        return MutateDoc(docId, doc => {
            const body = doc.getBody();
            let startParsing = false;
            let currentClass = '';

            for (let i = 0; i < body.getNumChildren(); i++) {
                const element = body.getChild(i);
                const type = element.getType();
                let elementText = '';

                try {
                    if (type === DocumentApp.ElementType.PARAGRAPH || type === DocumentApp.ElementType.LIST_ITEM) {
                        const textElement = element as GoogleAppsScript.Document.Paragraph | GoogleAppsScript.Document.ListItem;
                        elementText = textElement.getText().trim();
                    }
                } catch (e) {
                    // Ignore complex elements
                }

                if (startParsing && IsSectionLine(elementText) && !elementText.startsWith('Prepared Spells')) {
                    startParsing = false;
                    break;
                }

                if (elementText.startsWith('Prepared Spells')) {
                    startParsing = true;
                    continue;
                }

                if (startParsing) {
                    if (type === DocumentApp.ElementType.PARAGRAPH || type === DocumentApp.ElementType.LIST_ITEM) {
                        const matchedClass = Array.from(ClassesData.keys()).find(
                            cls => cls.toLowerCase() === elementText.toLowerCase()
                        );
                        if (matchedClass) {
                            currentClass = matchedClass;
                            continue;
                        }
                    }

                    if (currentClass.toLowerCase() === casterClass.toLowerCase()) {
                        if (type === DocumentApp.ElementType.LIST_ITEM) {
                            const listItem = element.asListItem();
                            if (listItem.getText().trim() !== '') {
                                console.log(`Replenishing prepared spell: ${listItem.getText().trim()}`);
                                listItem.editAsText().setStrikethrough(false);
                            }
                        }
                    }
                }
            }

            return { success: true };
        });
    } catch (error) {
        console.error('Error replenishing prepared spells in GDoc:', error);
        return { success: false, error: (error as Error).toString() };
    }
}

/**
 * Replenishes spontaneous spell slots (Y/Y) in Google Doc.
 */
export function ReplenishSpontaneousSlotsInGDoc(docId: string, casterClass: string): AdapterResult {
    try {
        return MutateDoc(docId, doc => {
            const body = doc.getBody();
            let startParsing = false;
            let currentClass = '';

            for (let i = 0; i < body.getNumChildren(); i++) {
                const element = body.getChild(i);
                const type = element.getType();
                let elementText = '';

                try {
                    if (type === DocumentApp.ElementType.PARAGRAPH || type === DocumentApp.ElementType.LIST_ITEM) {
                        const textElement = element as GoogleAppsScript.Document.Paragraph | GoogleAppsScript.Document.ListItem;
                        elementText = textElement.getText().trim();
                    }
                } catch (e) {
                    // Ignore complex elements
                }

                if (startParsing && IsSectionLine(elementText) && !elementText.startsWith('Prepared Spells')) {
                    startParsing = false;
                    break;
                }

                if (elementText.startsWith('Prepared Spells')) {
                    startParsing = true;
                    continue;
                }

                if (startParsing) {
                    if (type === DocumentApp.ElementType.PARAGRAPH || type === DocumentApp.ElementType.LIST_ITEM) {
                        const matchedClass = Array.from(ClassesData.keys()).find(
                            cls => cls.toLowerCase() === elementText.toLowerCase()
                        );
                        if (matchedClass) {
                            currentClass = matchedClass;
                            continue;
                        }
                    }

                    if (currentClass.toLowerCase() === casterClass.toLowerCase()) {
                        if (type === DocumentApp.ElementType.PARAGRAPH || type === DocumentApp.ElementType.LIST_ITEM) {
                            const textElement = element as GoogleAppsScript.Document.Paragraph | GoogleAppsScript.Document.ListItem;
                            const text = textElement.getText();
                            const match = text.match(/(\d+)\/(\d+)/);
                            if (match) {
                                const total = match[2];
                                const newText = text.replace(/(\d+)\/(\d+)/, `${total}/${total}`);
                                console.log(`Replenished spontaneous slots for ${currentClass}: '${text}' -> '${newText}'`);
                                if (type === DocumentApp.ElementType.PARAGRAPH) {
                                    (element as GoogleAppsScript.Document.Paragraph).setText(newText);
                                } else {
                                    (element as GoogleAppsScript.Document.ListItem).setText(newText);
                                }
                                textElement.editAsText().setStrikethrough(false);
                            }
                        }
                    }
                }
            }

            return { success: true };
        });
    } catch (error) {
        console.error('Error replenishing spontaneous slots in GDoc:', error);
        return { success: false, error: (error as Error).toString() };
    }
}

/**
 * Moves an item line from one section to another inside Google Docs
 */
export function MoveItemInGDoc(docId: string, itemName: string, fromSection: string, toSection: string): AdapterResult {
    try {
        return MutateDoc(docId, doc => {
            const body = doc.getBody();
            const paragraphs = body.getParagraphs();

            // 1. Find fromSection
            const fromSectionStartIndex = paragraphs.findIndex(paragraph =>
                paragraph.getText().includes(fromSection)
            );
            if (fromSectionStartIndex === -1) {
                return { success: false, error: `Section '${fromSection}' not found in document` };
            }

            let fromSectionEndIndex = fromSectionStartIndex + 1;
            while (fromSectionEndIndex < paragraphs.length &&
                !SECTION_NAMES.some(name => paragraphs[fromSectionEndIndex].getText().includes(name))) {
                fromSectionEndIndex++;
            }

            // Find item paragraph inside fromSection (prefer exact base-name match before substring fallback)
            const cleanTargetItem = itemName.trim().toLowerCase();
            let itemParagraphIndex = -1;
            for (let i = fromSectionStartIndex + 1; i < fromSectionEndIndex; i++) {
                const rawText = paragraphs[i].getText().trim();
                const withoutPref = rawText.replace(/^\[\*\]\s*/, '');
                const basePart = withoutPref.split('(')[0].split(/\s+x\s+/i)[0].trim().toLowerCase();
                if (rawText.toLowerCase() === cleanTargetItem || withoutPref.toLowerCase() === cleanTargetItem || basePart === cleanTargetItem) {
                    itemParagraphIndex = i;
                    break;
                }
            }
            if (itemParagraphIndex === -1) {
                for (let i = fromSectionStartIndex + 1; i < fromSectionEndIndex; i++) {
                    if (paragraphs[i].getText().toLowerCase().includes(cleanTargetItem)) {
                        itemParagraphIndex = i;
                        break;
                    }
                }
            }

            if (itemParagraphIndex === -1) {
                return { success: false, error: `Item '${itemName}' not found in ${fromSection} section` };
            }

            const itemParagraph = paragraphs[itemParagraphIndex];
            const itemText = itemParagraph.getText();

            // 2. Find toSection
            const toSectionStartIndex = paragraphs.findIndex(paragraph =>
                paragraph.getText().includes(toSection)
            );
            if (toSectionStartIndex === -1) {
                return { success: false, error: `Section '${toSection}' not found in document` };
            }

            let toSectionEndIndex = toSectionStartIndex + 1;
            while (toSectionEndIndex < paragraphs.length &&
                !SECTION_NAMES.some(name => paragraphs[toSectionEndIndex].getText().includes(name))) {
                toSectionEndIndex++;
            }

            // 3. Mutate: Remove from fromSection, insert into toSection
            itemParagraph.removeFromParent();

            // Adjust target index if it was after the removed paragraph
            let finalInsertIndex = toSectionEndIndex;
            if (itemParagraphIndex < toSectionEndIndex) {
                finalInsertIndex--;
            }

            body.insertParagraph(finalInsertIndex, itemText);

            return { success: true, message: `Successfully moved '${itemName}' from ${fromSection} to ${toSection}` };
        });
    } catch (error) {
        console.error('Error moving item in GDoc:', error);
        return { success: false, error: (error as Error).toString() };
    }
}

/**
 * Consumes an item from a section (decrements or removes it).
 */
export function ConsumeItemInGDoc(docId: string, itemName: string, sectionName: string): AdapterResult & { removedLineText?: string } {
    try {
        return MutateDoc(docId, doc => {
            const body = doc.getBody();
            const paragraphs = body.getParagraphs();

            // Find the section start
            const sectionStartIndex = paragraphs.findIndex(paragraph =>
                paragraph.getText().includes(sectionName)
            );
            if (sectionStartIndex === -1) {
                return { success: false, error: `Section '${sectionName}' not found in document` };
            }

            let sectionEndIndex = sectionStartIndex + 1;
            while (sectionEndIndex < paragraphs.length &&
                !SECTION_NAMES.some(name => paragraphs[sectionEndIndex].getText().includes(name))) {
                sectionEndIndex++;
            }

            // Find item paragraph inside section
            let itemParagraphIndex = -1;
            for (let i = sectionStartIndex + 1; i < sectionEndIndex; i++) {
                if (paragraphs[i].getText().toLowerCase().includes(itemName.toLowerCase())) {
                    itemParagraphIndex = i;
                    break;
                }
            }

            if (itemParagraphIndex === -1) {
                return { success: false, error: `Item '${itemName}' not found in ${sectionName} section` };
            }

            const itemParagraph = paragraphs[itemParagraphIndex];
            const originalLine = itemParagraph.getText();

            const decrementedLine = decrementOrRemoveLine(originalLine);

            if (decrementedLine === null) {
                itemParagraph.removeFromParent();
            } else {
                itemParagraph.setText(decrementedLine);
            }

            return { success: true, removedLineText: originalLine };
        });
    } catch (error) {
        console.error('Error consuming item in GDoc:', error);
        return { success: false, error: (error as Error).toString() };
    }
}

function decrementOrRemoveLine(line: string): string | null {
    const xMatch = line.match(/\b([xX×]\s*)(\d+)\b/);
    if (xMatch) {
        const prefix = xMatch[1];
        const count = parseInt(xMatch[2]);
        if (count > 1) {
            return line.replace(/\b([xX×]\s*)(\d+)\b/, `${prefix}${count - 1}`);
        } else {
            return null;
        }
    }

    const parenMatch = line.match(/\(\s*(\d+)\s*\)/);
    if (parenMatch) {
        const count = parseInt(parenMatch[1]);
        if (count > 1) {
            return line.replace(/\(\s*(\d+)\s*\)/, `(${count - 1})`);
        } else {
            return null;
        }
    }

    return null;
}

/**
 * Updates the `XP: <newXp>` line inside the `Advancement:` section of a Google Doc
 * and optionally appends a chronological log line at the end of that section.
 */
export function UpdateXpInGDoc(docId: string, newXp: number, logLine?: string): AdapterResult {
    try {
        return MutateDoc(docId, doc => {
            const body = doc.getBody();
            const numChildren = body.getNumChildren();
            let sectionIdx = -1;

            for (let i = 0; i < numChildren; i++) {
                const child = body.getChild(i);
                const type = child.getType();
                if (type !== DocumentApp.ElementType.PARAGRAPH && type !== DocumentApp.ElementType.LIST_ITEM) {
                    continue;
                }
                const text = (type === DocumentApp.ElementType.PARAGRAPH
                    ? child.asParagraph().getText()
                    : child.asListItem().getText()).trim();
                if (text === 'Advancement' || text === 'Advancement:') {
                    sectionIdx = i;
                    break;
                }
            }

            if (sectionIdx === -1) {
                return { success: false, error: 'Advancement section not found' };
            }

            let endIdx = numChildren;
            let xpChildIdx = -1;
            const xpLineRegex = /^\s*(?:XP|ExP|Experience(?:\s+Points)?)\s*:/i;

            for (let i = sectionIdx + 1; i < numChildren; i++) {
                const child = body.getChild(i);
                const type = child.getType();
                if (type !== DocumentApp.ElementType.PARAGRAPH && type !== DocumentApp.ElementType.LIST_ITEM) {
                    continue;
                }
                const text = (type === DocumentApp.ElementType.PARAGRAPH
                    ? child.asParagraph().getText()
                    : child.asListItem().getText()).trim();
                if (IsSectionLine(text)) {
                    endIdx = i;
                    break;
                }
                if (xpChildIdx === -1 && xpLineRegex.test(text)) {
                    xpChildIdx = i;
                }
            }

            const formattedXpLine = `XP: ${Math.max(0, Math.trunc(newXp))}`;
            if (xpChildIdx !== -1) {
                const xpChild = body.getChild(xpChildIdx);
                const xpElem = xpChild.getType() === DocumentApp.ElementType.PARAGRAPH
                    ? xpChild.asParagraph()
                    : xpChild.asListItem();
                xpElem.editAsText().setText(formattedXpLine);
            } else {
                body.insertParagraph(sectionIdx + 1, formattedXpLine);
                endIdx++;
            }

            const cleanLog = (logLine || '').trim();
            if (cleanLog) {
                let insertIdx = endIdx;
                while (insertIdx > sectionIdx + 1) {
                    const prev = body.getChild(insertIdx - 1);
                    const pType = prev.getType();
                    if (pType === DocumentApp.ElementType.PARAGRAPH && prev.asParagraph().getText().trim() === '') {
                        insertIdx--;
                    } else {
                        break;
                    }
                }
                body.insertParagraph(insertIdx, cleanLog);
            }

            return { success: true };
        });
    } catch (error) {
        console.error('Error updating XP in GDoc:', error);
        return { success: false, error: (error as Error).toString() };
    }
}

function escapeGDocRegex(s: string): string {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getChildText(child: GoogleAppsScript.Document.Element): string | null {
    const type = child.getType();
    if (type === DocumentApp.ElementType.PARAGRAPH) return child.asParagraph().getText();
    if (type === DocumentApp.ElementType.LIST_ITEM) return child.asListItem().getText();
    return null;
}

function setChildText(child: GoogleAppsScript.Document.Element, text: string): void {
    const type = child.getType();
    if (type === DocumentApp.ElementType.PARAGRAPH) {
        child.asParagraph().editAsText().setText(text);
    } else if (type === DocumentApp.ElementType.LIST_ITEM) {
        child.asListItem().editAsText().setText(text);
    }
}

function findGDocSectionBounds(
    body: GoogleAppsScript.Document.Body,
    sectionNames: readonly string[]
): { startIdx: number; endIdx: number } | null {
    const numChildren = body.getNumChildren();
    let startIdx = -1;
    for (let i = 0; i < numChildren; i++) {
        const raw = getChildText(body.getChild(i));
        if (raw === null) continue;
        const t = raw.trim();
        if (sectionNames.some(name => t === name || t === `${name}:`)) {
            startIdx = i;
            break;
        }
    }
    if (startIdx === -1) return null;

    let endIdx = numChildren;
    for (let i = startIdx + 1; i < numChildren; i++) {
        const raw = getChildText(body.getChild(i));
        if (raw === null) continue;
        if (IsSectionLine(raw.trim())) {
            endIdx = i;
            break;
        }
    }
    return { startIdx, endIdx };
}

function appendLinesToGDocSection(
    body: GoogleAppsScript.Document.Body,
    sectionNames: readonly string[],
    linesToAppend: readonly string[]
): void {
    if (linesToAppend.length === 0) return;
    const bounds = findGDocSectionBounds(body, sectionNames);
    if (!bounds) return;

    let insertIdx = bounds.endIdx;
    while (insertIdx > bounds.startIdx + 1) {
        const prevText = getChildText(body.getChild(insertIdx - 1));
        if (prevText !== null && prevText.trim() === '') {
            insertIdx--;
        } else {
            break;
        }
    }
    for (const line of linesToAppend) {
        body.insertParagraph(insertIdx, line);
        insertIdx++;
    }
}

/**
 * Applies an atomic D&D 3.5 Level-Up payload to a Google Doc in a single MutateDoc batch.
 */
export function ApplyLevelUpInGDoc(docId: string, payload: ApplyLevelUpPayload): AdapterResult {
    try {
        return MutateDoc(docId, doc => {
            const body = doc.getBody();
            const numChildren = body.getNumChildren();

            // 1. Update (Race Class X / Class Y) header line
            let updatedClass = false;
            const existingClassRegex = new RegExp(
                `(\\b${escapeGDocRegex(payload.className)}(?:\\s+of\\s+[^/\\d)]+?)?\\s+)(\\d+)`,
                'i'
            );
            for (let i = 0; i < numChildren; i++) {
                const child = body.getChild(i);
                const text = getChildText(child);
                if (text !== null && /^\([^)]+\)\s*$/.test(text.trim())) {
                    const updated = existingClassRegex.test(text)
                        ? text.replace(existingClassRegex, `$1${payload.newClassLevel}`)
                        : text.replace(/\)\s*$/, `/${payload.className} ${payload.newClassLevel})`);
                    setChildText(child, updated);
                    updatedClass = true;
                    break;
                }
            }
            if (!updatedClass) {
                return { success: false, error: 'Race/Class header line not found' };
            }

            // 2. Update Hp: current/max
            for (let i = 0; i < body.getNumChildren(); i++) {
                const child = body.getChild(i);
                const text = getChildText(child);
                if (text !== null && text.includes('Hp:')) {
                    const updated = text.replace(
                        /(Hp:\s*)(-?\d+)(\s*\/\s*)(\d+)/i,
                        (_m, prefix, curStr, sep, maxStr) => {
                            const cur = parseInt(curStr, 10) + payload.hpGain;
                            const max = parseInt(maxStr, 10) + payload.hpGain;
                            return `${prefix}${cur}${sep}${max}`;
                        }
                    );
                    setChildText(child, updated);
                    break;
                }
            }

            // 3. Update Ability Score (if granted this level)
            if (payload.abilityIncrease) {
                const ab = payload.abilityIncrease.ability;
                const abRegex = ab === 'Cha' ? /^\s*(?:Cha|Char)\s*:/i : new RegExp(`^\\s*${escapeGDocRegex(ab)}\\s*:`, 'i');
                for (let i = 0; i < body.getNumChildren(); i++) {
                    const child = body.getChild(i);
                    const text = getChildText(child);
                    if (text !== null && abRegex.test(text)) {
                        setChildText(child, text.replace(/(:\s*)(\d+)/, `$1${payload.abilityIncrease.newScore}`));
                        break;
                    }
                }
            }

            // 4. Update or append Skill ranks inside Skills:
            if (payload.skillEdits.length > 0) {
                const skillsBounds = findGDocSectionBounds(body, ['Skills']);
                if (skillsBounds) {
                    const toAppend: string[] = [];
                    for (const edit of payload.skillEdits) {
                        const skillLineRegex = new RegExp(`^\\s*${escapeGDocRegex(edit.name)}\\s*(?:\\([^)]*\\))?\\s*:`, 'i');
                        let matched = false;
                        for (let i = skillsBounds.startIdx + 1; i < skillsBounds.endIdx; i++) {
                            const child = body.getChild(i);
                            const text = getChildText(child);
                            if (text !== null && skillLineRegex.test(text)) {
                                setChildText(child, text.replace(/(:\s*)(\d+(?:\.\d+)?)/, `$1${edit.newRanks}`));
                                matched = true;
                                break;
                            }
                        }
                        if (!matched) {
                            const abPart = edit.ability && edit.ability !== 'None' ? ` (${edit.ability})` : '';
                            toAppend.push(`${edit.name}${abPart}: ${edit.newRanks}`);
                        }
                    }
                    appendLinesToGDocSection(body, ['Skills'], toAppend);
                }
            }

            // 5. Append Feats, Special Abilities, Maneuvers
            appendLinesToGDocSection(body, ['Feats'], payload.feats);
            appendLinesToGDocSection(body, ['Special Abilities'], payload.specialAbilities);
            appendLinesToGDocSection(body, ['Stances and Maneuvers', 'Maneuvers'], payload.maneuvers);

            // 6. Append Spells Known
            if (payload.spellsKnown.length > 0) {
                for (const sp of payload.spellsKnown) {
                    const spellsBounds = findGDocSectionBounds(body, ['Spells Known', 'Spells']);
                    if (!spellsBounds) break;
                    const levelHeaderRegex = new RegExp(`^\\s*level\\s+${sp.level}\\b`, 'i');
                    let levelIdx = -1;
                    for (let i = spellsBounds.startIdx + 1; i < spellsBounds.endIdx; i++) {
                        const text = getChildText(body.getChild(i));
                        if (text !== null && levelHeaderRegex.test(text)) {
                            levelIdx = i;
                            break;
                        }
                    }
                    if (levelIdx !== -1) {
                        let insertIdx = levelIdx + 1;
                        while (insertIdx < spellsBounds.endIdx) {
                            const text = getChildText(body.getChild(insertIdx));
                            if (text !== null && (/^\s*level\s+\d+/i.test(text) || IsSectionLine(text.trim()))) {
                                break;
                            }
                            insertIdx++;
                        }
                        body.insertParagraph(insertIdx, sp.name);
                    } else {
                        appendLinesToGDocSection(body, ['Spells Known', 'Spells'], [`level ${sp.level}:`, sp.name]);
                    }
                }
            }

            // 6b. Expand Prepared Spells slots in GDoc (preserving LIST_ITEM listId & nesting levels)
            if (payload.preparedSlotTargets && payload.preparedSlotTargets.length > 0) {
                expandPreparedSpellSlotsInGDocBody(body, payload.preparedSlotTargets);
            }

            // 7. Append Level N decision log entry to Advancement:
            if (payload.advancementLogLine) {
                appendLinesToGDocSection(body, ['Advancement'], [payload.advancementLogLine]);
            }

            return { success: true };
        });
    } catch (error) {
        console.error('Error applying level-up in GDoc:', error);
        return { success: false, error: (error as Error).toString() };
    }
}

function normalizeGDocPreparedLevelKey(rawHeader: string): string | null {
    const clean = rawHeader.trim();
    if (!clean.toLowerCase().startsWith('level')) return null;
    const num = GetFirstNumberFromALine(clean);
    if (num === null) return null;
    return clean.toLowerCase().includes('domain') ? `${num} - domain` : String(num);
}

function expandPreparedSpellSlotsInGDocBody(
    body: GoogleAppsScript.Document.Body,
    targets: readonly PreparedSpellSlotTarget[]
): void {
    if (!findGDocSectionBounds(body, ['Prepared Spells'])) {
        return;
    }

    const grouped = new Map<string, PreparedSpellSlotTarget[]>();
    for (const t of targets) {
        if (!grouped.has(t.casterClass)) {
            grouped.set(t.casterClass, []);
        }
        grouped.get(t.casterClass)!.push(t);
    }

    for (const [casterClass, classTargets] of grouped.entries()) {
        for (const target of classTargets) {
            const bounds = findGDocSectionBounds(body, ['Prepared Spells']);
            if (!bounds) return;

            let classHeaderIdx = -1;
            let templateHeaderItem: GoogleAppsScript.Document.ListItem | null = null;
            let templateSlotItem: GoogleAppsScript.Document.ListItem | null = null;

            for (let i = bounds.startIdx + 1; i < bounds.endIdx; i++) {
                const child = body.getChild(i);
                const text = getChildText(child);
                if (text !== null && text.trim().toLowerCase() === casterClass.toLowerCase()) {
                    classHeaderIdx = i;
                    break;
                }
            }
            if (classHeaderIdx === -1) break;

            let classEndIdx = bounds.endIdx;
            for (let i = classHeaderIdx + 1; i < bounds.endIdx; i++) {
                const child = body.getChild(i);
                const text = getChildText(child);
                if (text === null) continue;
                const trimmed = text.trim();
                if (trimmed !== '' && ClassesData.has(trimmed) && trimmed.toLowerCase() !== casterClass.toLowerCase()) {
                    classEndIdx = i;
                    break;
                }
                if (child.getType() === DocumentApp.ElementType.LIST_ITEM) {
                    const li = child.asListItem();
                    if (normalizeGDocPreparedLevelKey(trimmed) !== null) {
                        if (!templateHeaderItem) templateHeaderItem = li;
                    } else if (!templateSlotItem) {
                        templateSlotItem = li;
                    }
                }
            }

            let lvlHeaderIdx = -1;
            for (let i = classHeaderIdx + 1; i < classEndIdx; i++) {
                const text = getChildText(body.getChild(i));
                if (text !== null && normalizeGDocPreparedLevelKey(text) === target.levelKey) {
                    lvlHeaderIdx = i;
                    break;
                }
            }

            const insertSlotElement = (atIdx: number) => {
                if (templateSlotItem) {
                    const li = body.insertListItem(atIdx, '');
                    li.setListId(templateSlotItem);
                    li.setNestingLevel(templateSlotItem.getNestingLevel());
                    li.setGlyphType(templateSlotItem.getGlyphType());
                } else {
                    body.insertParagraph(atIdx, '[o]');
                }
            };

            if (lvlHeaderIdx !== -1) {
                let existingSlots = 0;
                let lastSlotIdx = lvlHeaderIdx;
                for (let j = lvlHeaderIdx + 1; j < classEndIdx; j++) {
                    const child = body.getChild(j);
                    const text = getChildText(child);
                    if (text === null) continue;
                    if (normalizeGDocPreparedLevelKey(text) !== null) {
                        break;
                    }
                    const isListSlot = child.getType() === DocumentApp.ElementType.LIST_ITEM;
                    if (isListSlot || text.trim() !== '') {
                        existingSlots++;
                        lastSlotIdx = j;
                    }
                }
                if (existingSlots < target.minSlots) {
                    const deficit = target.minSlots - existingSlots;
                    for (let k = 0; k < deficit; k++) {
                        insertSlotElement(lastSlotIdx + 1 + k);
                    }
                }
            } else {
                let insertIdx = classEndIdx;
                while (insertIdx > classHeaderIdx + 1) {
                    const prevChild = body.getChild(insertIdx - 1);
                    const prevText = getChildText(prevChild);
                    if (
                        prevChild.getType() === DocumentApp.ElementType.PARAGRAPH &&
                        prevText !== null &&
                        prevText.trim() === ''
                    ) {
                        insertIdx--;
                    } else {
                        break;
                    }
                }
                if (templateHeaderItem) {
                    const hdr = body.insertListItem(insertIdx, target.levelHeader);
                    hdr.setListId(templateHeaderItem);
                    hdr.setNestingLevel(templateHeaderItem.getNestingLevel());
                    hdr.setGlyphType(templateHeaderItem.getGlyphType());
                } else {
                    body.insertParagraph(insertIdx, target.levelHeader);
                }
                for (let k = 0; k < target.minSlots; k++) {
                    insertSlotElement(insertIdx + 1 + k);
                }
            }
        }
    }
}


