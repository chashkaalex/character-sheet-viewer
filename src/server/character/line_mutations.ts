import { QueuedDocOpPayload } from '../../db/character_cache_types';
import { ClassesData } from '../classes_data/classes_general_data';
import { AdapterResult } from './common_types';
import { ExtractManeuverFromLine, FormatManeuverLineWithState, ManeuverStateUpdate } from './maneuvers';
import { IsSectionLine } from './parsers/doc_parser';
import { GetFirstNumberFromALine, normalizeQuotes } from './parser_utils';

export interface LineMutationResult extends AdapterResult {
  lines: string[];
  changed?: boolean;
  removedLineText?: string;
}

/**
 * Decrements an inline item quantity (e.g. "x 2", "×2", "(2)") or returns null if quantity reaches 0.
 */
export function decrementOrRemoveLine(line: string): string | null {
  const xMatch = line.match(/\b([xX×]\s*)(\d+)\b/);
  if (xMatch) {
    const prefix = xMatch[1];
    const count = parseInt(xMatch[2], 10);
    if (count > 1) {
      return line.replace(/\b([xX×]\s*)(\d+)\b/, `${prefix}${count - 1}`);
    }
    return null;
  }

  const parenMatch = line.match(/\(\s*(\d+)\s*\)/);
  if (parenMatch) {
    const count = parseInt(parenMatch[1], 10);
    if (count > 1) {
      return line.replace(/\(\s*(\d+)\s*\)/, `(${count - 1})`);
    }
    return null;
  }

  return null;
}

/**
 * Locates the line index of a specific prepared spell slot inside a raw lines array.
 */
export function getSpellLineIndex(
  lines: readonly string[],
  casterClass: string,
  spellLevel: string | number,
  slotIndex: number
): number {
  const startIdx = lines.findIndex(l => l.startsWith('Prepared Spells'));
  if (startIdx === -1) return -1;

  let inClass = false;
  let currentLevel: number | null = -1;
  let slotCount = -1;

  for (let i = startIdx + 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (IsSectionLine(line) && !line.startsWith('Spells')) break;
    if (!line) continue;

    if (line === casterClass) {
      inClass = true;
      if (casterClass === 'BardicSpecial') {
        currentLevel = 1;
        slotCount = -1;
      }
      continue;
    } else if (inClass && line !== casterClass && ClassesData.has(line)) {
      inClass = false;
    }

    if (inClass) {
      if (line.toLowerCase().includes('level')) {
        currentLevel = GetFirstNumberFromALine(line);
        const isDomainTarget = spellLevel.toString().includes('domain');
        const isDomainCurrent = line.toLowerCase().includes('domain');
        if (isDomainTarget !== isDomainCurrent) {
          currentLevel = -1;
        }
        slotCount = -1;
      } else if (
        currentLevel !== -1 &&
        currentLevel !== null &&
        currentLevel.toString() === parseFloat(spellLevel.toString()).toString()
      ) {
        slotCount++;
        if (slotCount === slotIndex) {
          return i;
        }
      }
    }
  }
  return -1;
}

function mutateUpdateHp(lines: string[], newHp: number): LineMutationResult {
  let found = false;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].includes('Hp:')) {
      lines[i] = lines[i].replace(/(Hp:\s*)-?\d+/, `$1${newHp}`);
      found = true;
      break;
    }
  }
  return { success: true, lines, changed: found };
}

function mutateAddStatus(lines: string[], statusLine: string): LineMutationResult {
  const statusSectionIdx = lines.findIndex(l => l.startsWith('Statuses'));
  if (statusSectionIdx === -1) {
    return { success: false, error: 'Statuses section not found', lines };
  }

  let insertIdx = statusSectionIdx + 1;
  while (insertIdx < lines.length && !IsSectionLine(lines[insertIdx])) {
    insertIdx++;
  }

  lines.splice(insertIdx, 0, statusLine);
  return { success: true, lines, changed: true };
}

function mutateRemoveStatus(lines: string[], statusLine: string): LineMutationResult {
  const statusSectionIdx = lines.findIndex(l => l.startsWith('Statuses'));
  if (statusSectionIdx === -1) {
    return { success: false, error: 'Statuses section not found', lines };
  }

  const trimmedStatus = statusLine.trim();
  const baseName = trimmedStatus.replace(/\s+[+-]\d+$/, '').trim();
  const escapedBase = baseName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const statusPattern = new RegExp(`^\\s*${escapedBase}(\\s+[+-]\\d+)?\\s*:`, 'i');

  let removeIdx = -1;
  for (let i = statusSectionIdx + 1; i < lines.length; i++) {
    if (IsSectionLine(lines[i])) break;
    const line = lines[i];
    if (statusPattern.test(line) || line.trim() === trimmedStatus) {
      removeIdx = i;
      break;
    }
  }

  if (removeIdx !== -1) {
    lines.splice(removeIdx, 1);
    return { success: true, lines, changed: true };
  }

  return { success: false, error: 'Status line not found', lines };
}

function mutateRemoveAllStatuses(lines: string[]): LineMutationResult {
  const statusSectionIdx = lines.findIndex(l => l.startsWith('Statuses'));
  if (statusSectionIdx === -1) {
    return { success: false, error: 'Statuses section not found', lines };
  }

  let endIdx = statusSectionIdx + 1;
  while (endIdx < lines.length && !IsSectionLine(lines[endIdx])) {
    endIdx++;
  }

  let changed = false;
  for (let i = endIdx - 1; i > statusSectionIdx; i--) {
    if (lines[i].trim() !== '') {
      lines.splice(i, 1);
      changed = true;
    }
  }

  return { success: true, lines, changed };
}

function mutateMarkSpellAsCast(
  lines: string[],
  casterClass: string,
  spellLevel: string | number,
  slotIndex: number,
  spellName: string,
  isSpontaneous: boolean
): LineMutationResult {
  const lineIdx = getSpellLineIndex(lines, casterClass, spellLevel, slotIndex);
  if (lineIdx === -1) {
    return { success: false, error: 'Spell slot not found in file', lines };
  }

  let line = lines[lineIdx];
  if (!isSpontaneous && !normalizeQuotes(line).includes(normalizeQuotes(spellName))) {
    console.warn(`Warning: Marking spell as cast, but slot text (${line}) doesn't match expected spell (${spellName})`);
  }

  let changed = false;
  if (!line.trim().startsWith('[x]')) {
    line = `[x] ${line}`;
    lines[lineIdx] = line;
    changed = true;
  }

  return { success: true, lines, changed };
}

function mutateDecrementSpontaneousSlots(
  lines: string[],
  casterClass: string,
  spellLevel: string | number
): LineMutationResult {
  const sectionName = 'Prepared Spells';
  let marker = `Level ${spellLevel}:`;
  if (casterClass === 'Bard' && spellLevel === 'songs') {
    marker = 'songs:';
  }

  const sectionIdx = lines.findIndex(l => l.trim().startsWith(sectionName));
  if (sectionIdx === -1) {
    return { success: false, error: `${sectionName} section not found`, lines };
  }

  for (let i = sectionIdx; i < lines.length; i++) {
    if (i > sectionIdx && IsSectionLine(lines[i])) break;

    const line = lines[i];
    if (line.toLowerCase().includes(marker.toLowerCase())) {
      const match = line.match(/(\d+)\/(\d+)/);
      if (match) {
        const remaining = parseInt(match[1], 10);
        const total = parseInt(match[2], 10);
        if (remaining > 0) {
          let newLine = line.replace(`${remaining}/${total}`, `${remaining - 1}/${total}`);
          if (newLine.trim().startsWith('[x]')) {
            newLine = newLine.replace('[x]', '').trim();
          }
          lines[i] = newLine;
          return { success: true, lines, changed: true };
        }
        return { success: false, error: 'No slots remaining', lines };
      }
    }
  }
  return { success: false, error: `${marker} matching slots not found`, lines };
}

function mutateSetPreparedSpell(
  lines: string[],
  casterClass: string,
  spellLevel: string | number,
  slotIndex: number,
  spellName: string
): LineMutationResult {
  const lineIdx = getSpellLineIndex(lines, casterClass, spellLevel, slotIndex);
  if (lineIdx === -1) {
    return { success: false, error: 'Spell slot not found in file', lines };
  }

  lines[lineIdx] = spellName.trim() === '' ? '[o]' : spellName;
  return { success: true, lines, changed: true };
}

function mutateReplenishPreparedSpells(lines: string[], casterClass: string): LineMutationResult {
  const startIdx = lines.findIndex(l => l.trim().startsWith('Prepared Spells'));
  if (startIdx === -1) {
    return { success: false, error: 'Prepared Spells section not found', lines };
  }

  let inClass = false;
  let changed = false;

  for (let i = startIdx + 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (IsSectionLine(line) && !line.startsWith('Spells')) break;

    if (line === casterClass) {
      inClass = true;
      continue;
    } else if (inClass && ClassesData.has(line)) {
      inClass = false;
    }

    if (inClass && lines[i].trim().startsWith('[x]')) {
      const stripped = lines[i].replace('[x]', '').trim();
      lines[i] = stripped === '' ? '[o]' : stripped;
      changed = true;
    }
  }

  return { success: true, lines, changed };
}

function mutateReplenishSpontaneousSlots(lines: string[], casterClass: string): LineMutationResult {
  const startIdx = lines.findIndex(l => l.trim().startsWith('Prepared Spells'));
  if (startIdx === -1) {
    return { success: false, error: 'Prepared Spells section not found', lines };
  }

  let inClass = false;
  let changed = false;

  for (let i = startIdx + 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (IsSectionLine(line) && !line.startsWith('Spells')) break;

    if (line === casterClass) {
      inClass = true;
      continue;
    } else if (inClass && ClassesData.has(line)) {
      inClass = false;
    }

    if (inClass) {
      const match = lines[i].match(/(\d+)\/(\d+)/);
      if (match) {
        const total = match[2];
        let newLine = lines[i].replace(/(\d+)\/(\d+)/, `${total}/${total}`);
        if (newLine.trim().startsWith('[x]')) {
          newLine = newLine.replace('[x]', '').trim();
        }
        lines[i] = newLine;
        changed = true;
      }
    }
  }

  return { success: true, lines, changed };
}

function mutateMoveItem(
  lines: string[],
  itemName: string,
  fromSection: string,
  toSection: string
): LineMutationResult {
  const fromIdx = lines.findIndex(l => l.trim() === fromSection || l.trim() === `${fromSection}:`);
  const toIdx = lines.findIndex(l => l.trim() === toSection || l.trim() === `${toSection}:`);

  if (fromIdx === -1) return { success: false, error: `Source section ${fromSection} not found`, lines };
  if (toIdx === -1) return { success: false, error: `Target section ${toSection} not found`, lines };

  let itemIdx = -1;
  for (let i = fromIdx + 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (IsSectionLine(line)) break;
    if (line.toLowerCase().includes(itemName.toLowerCase())) {
      itemIdx = i;
      break;
    }
  }

  if (itemIdx === -1) {
    return { success: false, error: `Item '${itemName}' not found in ${fromSection}`, lines };
  }

  const itemLine = lines[itemIdx];
  lines.splice(itemIdx, 1);

  const newToIdx = lines.findIndex(l => l.trim() === toSection || l.trim() === `${toSection}:`);
  let insertIdx = newToIdx + 1;
  while (insertIdx < lines.length && !IsSectionLine(lines[insertIdx])) {
    insertIdx++;
  }

  lines.splice(insertIdx, 0, itemLine);
  return { success: true, lines, changed: true };
}

function mutateConsumeItem(
  lines: string[],
  itemName: string,
  sectionName: string
): LineMutationResult {
  const sectionIdx = lines.findIndex(l => l.trim() === sectionName || l.trim() === `${sectionName}:`);
  if (sectionIdx === -1) return { success: false, error: `Section ${sectionName} not found`, lines };

  let itemIdx = -1;
  for (let i = sectionIdx + 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (IsSectionLine(line)) break;
    if (line.toLowerCase().includes(itemName.toLowerCase())) {
      itemIdx = i;
      break;
    }
  }

  if (itemIdx === -1) {
    return { success: false, error: `Item '${itemName}' not found in ${sectionName}`, lines };
  }

  const originalLine = lines[itemIdx];
  const decrementedLine = decrementOrRemoveLine(originalLine);

  if (decrementedLine === null) {
    lines.splice(itemIdx, 1);
  } else {
    lines[itemIdx] = decrementedLine;
  }

  return { success: true, lines, changed: true, removedLineText: originalLine };
}

function mutateUpdateManeuverStates(
  lines: string[],
  updates: Record<string, ManeuverStateUpdate>
): LineMutationResult {
  const normalizedUpdates = new Map<string, ManeuverStateUpdate>();
  Object.entries(updates).forEach(([name, state]) => {
    normalizedUpdates.set(name.trim().toLowerCase(), state);
  });
  if (normalizedUpdates.size === 0) return { success: true, lines, changed: false };

  let inManeuverSection = false;
  let updatedAny = false;
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (IsSectionLine(trimmed)) {
      inManeuverSection =
        trimmed.startsWith('Stances and Maneuvers') ||
        trimmed.startsWith('Readied Maneuvers') ||
        trimmed.startsWith('Maneuvers');
      continue;
    }
    if (!inManeuverSection || !trimmed) continue;

    const parsed = ExtractManeuverFromLine(lines[i], false);
    if (!parsed || parsed.type === 'Stance') continue;

    const targetState = normalizedUpdates.get(parsed.name.toLowerCase());
    if (targetState) {
      lines[i] = FormatManeuverLineWithState(lines[i], targetState);
      updatedAny = true;
    }
  }

  return { success: true, lines, changed: updatedAny };
}

function mutateUpdateXp(
  lines: string[],
  newXp: number,
  logLine?: string
): LineMutationResult {
  const sectionIdx = lines.findIndex(l => {
    const t = l.trim();
    return t === 'Advancement' || t === 'Advancement:';
  });
  if (sectionIdx === -1) {
    return { success: false, error: 'Advancement section not found', lines };
  }

  let endIdx = sectionIdx + 1;
  while (endIdx < lines.length && !IsSectionLine(lines[endIdx])) {
    endIdx++;
  }

  const xpLineRegex = /^\s*(?:XP|ExP|Experience(?:\s+Points)?)\s*:/i;
  let xpIdx = -1;
  for (let i = sectionIdx + 1; i < endIdx; i++) {
    if (xpLineRegex.test(lines[i])) {
      xpIdx = i;
      break;
    }
  }

  const formattedXpLine = `XP: ${Math.max(0, Math.trunc(newXp))}`;
  if (xpIdx !== -1) {
    lines[xpIdx] = formattedXpLine;
  } else {
    lines.splice(sectionIdx + 1, 0, formattedXpLine);
    endIdx++;
  }

  const cleanLog = (logLine || '').trim();
  if (cleanLog) {
    // Insert right before the next section header (skipping trailing blank lines inside Advancement)
    let insertIdx = endIdx;
    while (insertIdx > sectionIdx + 1 && lines[insertIdx - 1].trim() === '') {
      insertIdx--;
    }
    lines.splice(insertIdx, 0, cleanLog);
  }

  return { success: true, lines, changed: true };
}

/**
 * Pure line-array mutation engine for raw character sheet lines.
 * Clones `sourceLines` before applying `op` so callers never experience accidental in-place mutation.
 */
export function applyDocOpToLines(
  sourceLines: readonly string[],
  op: QueuedDocOpPayload
): LineMutationResult {
  const lines = [...sourceLines];

  switch (op.type) {
    case 'UpdateHp':
      return mutateUpdateHp(lines, op.newHp);
    case 'AddStatus':
      return mutateAddStatus(lines, op.statusLine);
    case 'RemoveStatus':
      return mutateRemoveStatus(lines, op.statusLine);
    case 'RemoveAllStatuses':
      return mutateRemoveAllStatuses(lines);
    case 'MarkSpellAsCast':
      return mutateMarkSpellAsCast(
        lines,
        op.casterClass,
        op.spellLevel,
        op.slotIndex,
        op.spellName,
        op.isSpontaneous
      );
    case 'DecrementSpontaneousSlots':
      return mutateDecrementSpontaneousSlots(lines, op.casterClass, op.spellLevel);
    case 'SetPreparedSpell':
      return mutateSetPreparedSpell(
        lines,
        op.casterClass,
        op.spellLevel,
        op.slotIndex,
        op.spellName
      );
    case 'ReplenishPreparedSpells':
      return mutateReplenishPreparedSpells(lines, op.casterClass);
    case 'ReplenishSpontaneousSlots':
      return mutateReplenishSpontaneousSlots(lines, op.casterClass);
    case 'MoveItem':
      return mutateMoveItem(lines, op.itemName, op.fromSection, op.toSection);
    case 'ConsumeItem':
      return mutateConsumeItem(lines, op.itemName, op.sectionName);
    case 'UpdateManeuverStates':
      return mutateUpdateManeuverStates(lines, op.updates);
    case 'UpdateXp':
      return mutateUpdateXp(lines, op.newXp, op.logLine);
  }
}
