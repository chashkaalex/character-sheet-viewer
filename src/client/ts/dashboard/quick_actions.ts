import { characterRep } from '../state';
import {
  DEFAULT_QUICK_ACTIONS,
  QuickActionEntry,
  quickActionKey,
  sanitizeQuickActions
} from '../../../server/character/character_preferences';
import { showSpellPopup } from '../spells/spell_popup';
import { showMovePopup, showNumberActionPopup, renderGeneralActionsUI } from '../spells/general_actions';
import { renderSpellsUI } from '../spells/spell_slots';

export interface ResolvedQuickActionState {
  entry: QuickActionEntry;
  label: string;
  badge: string;
  disabled: boolean;
  isActive: boolean;
  title: string;
  uiSlotData?: Record<string, any>;
}

function getStorageKey(docId: string): string {
  return docId ? `quickActions:${docId}` : 'quickActions';
}

function escapeHtml(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Returns the current character's Quick Actions list (pre-seeded with Move and Total Defense
 * only when the character has never customized the list).
 */
export function getQuickActions(): QuickActionEntry[] {
  if (characterRep && Array.isArray(characterRep.quickActions)) {
    return sanitizeQuickActions(characterRep.quickActions);
  }
  const docId = characterRep?.docId || '';
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(getStorageKey(docId));
      if (raw !== null) {
        return sanitizeQuickActions(JSON.parse(raw));
      }
    }
  } catch {
    // Ignore storage errors
  }
  return DEFAULT_QUICK_ACTIONS.map(entry => ({ ...entry }));
}

export function isQuickActionPinned(entry: QuickActionEntry): boolean {
  const targetKey = quickActionKey(entry);
  return getQuickActions().some(item => quickActionKey(item) === targetKey);
}

export function saveQuickActions(entries: QuickActionEntry[]): QuickActionEntry[] {
  const sanitized = sanitizeQuickActions(entries);
  if (characterRep) {
    characterRep.quickActions = sanitized;
  }
  const docId = characterRep?.docId || '';
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(getStorageKey(docId), JSON.stringify(sanitized));
    }
  } catch {
    // Ignore storage errors
  }

  renderQuickActionsUI();
  renderGeneralActionsUI();
  renderSpellsUI();

  if (docId && typeof google !== 'undefined' && google.script?.run && typeof (google.script.run as any).SetQuickActionsPreference === 'function') {
    (google.script.run as any).SetQuickActionsPreference(docId, sanitized);
  }

  return sanitized;
}

export function toggleQuickAction(entry: QuickActionEntry): boolean {
  const current = getQuickActions();
  const targetKey = quickActionKey(entry);
  const exists = current.some(item => quickActionKey(item) === targetKey);
  const next = exists
    ? current.filter(item => quickActionKey(item) !== targetKey)
    : [...current, entry];
  saveQuickActions(next);
  return !exists;
}

export function toggleQuickActionPin(kind: 'action' | 'spell', primary: string, secondary = '', level = ''): void {
  if (kind === 'action') {
    toggleQuickAction({ kind: 'action', name: primary });
  } else {
    toggleQuickAction(
      level
        ? { kind: 'spell', casterClass: primary, spellName: secondary, level }
        : { kind: 'spell', casterClass: primary, spellName: secondary }
    );
  }
}

export function removeQuickActionAt(index: number): void {
  const current = getQuickActions();
  if (index < 0 || index >= current.length) return;
  const next = current.filter((_, i) => i !== index);
  saveQuickActions(next);
}

/**
 * Resolves live status, remaining count badge, disabled state, and UISlotData for a Quick Action entry.
 */
export function resolveQuickActionState(entry: QuickActionEntry): ResolvedQuickActionState {
  if (entry.kind === 'action') {
    const actionName = entry.name;
    const availableActions: string[] = Array.isArray(characterRep?.actions) ? characterRep.actions : [];
    const metadata = (characterRep as any)?.actionsMetadata?.[actionName];
    const hasAction = availableActions.includes(actionName);
    const statusName = (metadata && metadata.statusName) || actionName;
    const isActive = Boolean(
      characterRep?.statuses?.some((s: any) =>
        s.name === statusName || s.name.startsWith(statusName + ' +') || s.name.startsWith(statusName + ' -')
      )
    );
    const category = (metadata && metadata.category) || 'general';
    const catResource = (characterRep as any)?.actionCategoryResources?.[category];
    const categoryExhausted = Boolean(catResource && catResource.remaining <= 0);
    const dailyExhausted = Boolean(metadata && typeof metadata.usesRemaining === 'number' && metadata.usesRemaining <= 0);
    const lacksSacrificeSlot = Boolean(metadata && Array.isArray(metadata.eligibleSacrificeSlots) && metadata.eligibleSacrificeSlots.length === 0);

    let badge = '';
    if (metadata && typeof metadata.usesRemaining === 'number' && typeof metadata.maxUses === 'number') {
      badge = `${metadata.usesRemaining}/${metadata.maxUses}`;
    } else if (catResource) {
      badge = `${catResource.remaining}/${catResource.max}`;
    }

    const disabled = !hasAction || categoryExhausted || dailyExhausted || lacksSacrificeSlot;
    const title = !hasAction
      ? `${actionName} (not available on this character)`
      : disabled
        ? `${actionName} (no uses remaining)`
        : actionName;

    return {
      entry,
      label: actionName,
      badge,
      disabled,
      isActive,
      title,
      uiSlotData: {
        level: 'actions',
        slot: 0,
        spell: actionName,
        isUsed: isActive || dailyExhausted,
        isValid: !categoryExhausted && !lacksSacrificeSlot,
        isEmpty: false,
        isDomain: false,
        casterClass: 'Actions',
        preparation: 'Actions'
      }
    };
  }

  // Spell resolution
  const classList: any[] = characterRep?.spellCasting?.classSpellCastingData || [];
  const casterData = classList.find(
    (c: any) => String(c.className || '').toLowerCase() === entry.casterClass.toLowerCase()
  );

  if (!casterData) {
    return {
      entry,
      label: entry.spellName,
      badge: '0',
      disabled: true,
      isActive: false,
      title: `${entry.spellName} (${entry.casterClass} not available)`
    };
  }

  const preparation = casterData.preparation || 'Prepared';
  const preparedSpells: Record<string, any[]> = casterData.preparedSpells || {};

  if (preparation === 'Spontaneous') {
    const knownSpells: Record<string, any[]> = casterData.knownSpells || {};
    let resolvedLevel: string | null = entry.level ?? null;

    if (resolvedLevel === null) {
      for (const [lvlKey, list] of Object.entries(knownSpells)) {
        if (!Array.isArray(list)) continue;
        const found = list.some((sp: any) => {
          const name = typeof sp === 'string' ? sp : (sp?.spellName || '');
          return name.toLowerCase() === entry.spellName.toLowerCase();
        });
        if (found) {
          resolvedLevel = String(lvlKey);
          break;
        }
      }
    }

    const levelNum = resolvedLevel !== null && !isNaN(Number(resolvedLevel)) ? Number(resolvedLevel) : 0;
    const levelSlots = Array.isArray(preparedSpells[String(levelNum)]) ? preparedSpells[String(levelNum)] : [];
    const remaining = levelSlots.filter((s: any) => !(s && (s.used || s.isUsed))).length;
    const disabled = resolvedLevel === null || remaining <= 0;

    return {
      entry,
      label: entry.spellName,
      badge: `${remaining}`,
      disabled,
      isActive: false,
      title: disabled
        ? `${entry.spellName} (${casterData.className} Lvl ${levelNum} — no slots left)`
        : `Cast ${entry.spellName} (${casterData.className} Lvl ${levelNum}, ${remaining} slots left)`,
      uiSlotData: {
        level: levelNum,
        slot: 0,
        spell: entry.spellName,
        isUsed: disabled,
        isValid: true,
        isEmpty: false,
        isDomain: false,
        casterClass: casterData.className,
        preparation: 'Spontaneous'
      }
    };
  }

  // Prepared caster: scan all prepared & domain slots for matching spellName
  let unusedCount = 0;
  let firstUnused: { level: number; slotIndex: number; isDomain: boolean; spellName: string; isValid: boolean } | null = null;

  const sortedLevelKeys = Object.keys(preparedSpells).sort((a, b) => {
    const aDomain = a.includes('domain') ? 1 : 0;
    const bDomain = b.includes('domain') ? 1 : 0;
    const aNum = parseInt(a, 10) || 0;
    const bNum = parseInt(b, 10) || 0;
    if (aNum !== bNum) return aNum - bNum;
    return aDomain - bDomain; // Prefer normal slot before domain slot
  });

  for (const lvlKey of sortedLevelKeys) {
    const slots = preparedSpells[lvlKey];
    if (!Array.isArray(slots)) continue;
    const isDomain = lvlKey.toLowerCase().includes('domain');
    const numericLevel = parseInt(lvlKey, 10) || 0;

    slots.forEach((slotData: any, idx: number) => {
      if (!slotData || slotData.isEmpty) return;
      const slotSpell = typeof slotData === 'string' ? slotData : (slotData.spell || '');
      const isUsed = typeof slotData === 'object' ? Boolean(slotData.used || slotData.isUsed) : false;
      const isValid = typeof slotData === 'object' ? (slotData.isValid !== false) : true;
      if (slotSpell.toLowerCase() === entry.spellName.toLowerCase() && !isUsed) {
        unusedCount++;
        if (!firstUnused) {
          firstUnused = {
            level: numericLevel,
            slotIndex: idx,
            isDomain,
            spellName: slotSpell,
            isValid
          };
        }
      }
    });
  }

  const disabled = unusedCount === 0 || !firstUnused;
  return {
    entry,
    label: entry.spellName,
    badge: `×${unusedCount}`,
    disabled,
    isActive: false,
    title: disabled
      ? `${entry.spellName} (${casterData.className} — none prepared/remaining)`
      : `Cast ${entry.spellName} (${casterData.className}, ${unusedCount} prepared)`,
    uiSlotData: firstUnused
      ? {
        level: firstUnused.level,
        slot: firstUnused.slotIndex,
        spell: firstUnused.spellName,
        isUsed: false,
        isValid: firstUnused.isValid,
        isEmpty: false,
        isDomain: firstUnused.isDomain,
        casterClass: casterData.className,
        preparation: 'Prepared'
      }
      : undefined
  };
}

export function triggerQuickAction(index: number, buttonEl: HTMLElement): void {
  const entries = getQuickActions();
  const entry = entries[index];
  if (!entry) return;

  const resolved = resolveQuickActionState(entry);
  if (resolved.disabled) return;

  if (entry.kind === 'action') {
    const metadata = (characterRep as any)?.actionsMetadata?.[entry.name];
    if (metadata && metadata.acceptsNumber) {
      showNumberActionPopup(buttonEl, entry.name, metadata);
      return;
    }
    if (entry.name === 'Move') {
      showMovePopup(buttonEl);
      return;
    }
  }

  if (resolved.uiSlotData) {
    showSpellPopup(buttonEl, resolved.uiSlotData);
  }
}

export function onQuickActionAddSelected(selectEl: HTMLSelectElement): void {
  if (!selectEl || !selectEl.value) return;
  const raw = selectEl.value;
  selectEl.value = '';
  try {
    const parsed = JSON.parse(raw) as QuickActionEntry;
    if (!isQuickActionPinned(parsed)) {
      toggleQuickAction(parsed);
    }
  } catch {
    // Ignore malformed option value
  }
}

/**
 * Collects all available Actions and Spells for the "+ Pin Action / Spell..." dropdown.
 */
function buildAddSelectOptionsHtml(pinnedKeys: Set<string>): string {
  let html = '<option value="">+ Pin Action / Spell...</option>';

  const actions: string[] = Array.isArray(characterRep?.actions) ? characterRep.actions : [];
  const unpinnedActions = actions.filter(name => !pinnedKeys.has(quickActionKey({ kind: 'action', name })));
  if (unpinnedActions.length > 0) {
    html += '<optgroup label="Actions">';
    unpinnedActions.forEach(name => {
      const value = escapeHtml(JSON.stringify({ kind: 'action', name }));
      html += `<option value="${value}">${escapeHtml(name)}</option>`;
    });
    html += '</optgroup>';
  }

  const classList: any[] = characterRep?.spellCasting?.classSpellCastingData || [];
  classList.forEach((casterData: any) => {
    const casterClass = String(casterData.className || '');
    if (!casterClass) return;
    const seenSpells = new Map<string, { spellName: string; level?: string }>();

    if (casterData.preparation === 'Spontaneous' && casterData.knownSpells) {
      Object.entries(casterData.knownSpells as Record<string, any[]>).forEach(([lvl, list]) => {
        if (!Array.isArray(list)) return;
        list.forEach(sp => {
          const spellName = typeof sp === 'string' ? sp : (sp?.spellName || '');
          if (!spellName) return;
          const lower = spellName.toLowerCase();
          if (!seenSpells.has(lower)) {
            seenSpells.set(lower, { spellName, level: String(lvl) });
          }
        });
      });
    } else if (casterData.preparedSpells) {
      Object.entries(casterData.preparedSpells as Record<string, any[]>).forEach(([lvl, list]) => {
        if (!Array.isArray(list)) return;
        list.forEach(slot => {
          if (!slot || slot.isEmpty) return;
          const spellName = typeof slot === 'string' ? slot : (slot.spell || '');
          if (!spellName) return;
          const lower = spellName.toLowerCase();
          if (!seenSpells.has(lower)) {
            seenSpells.set(lower, { spellName, level: String(parseInt(lvl, 10) || 0) });
          }
        });
      });
    }

    const unpinnedSpells = Array.from(seenSpells.values())
      .filter(s => !pinnedKeys.has(quickActionKey({ kind: 'spell', casterClass, spellName: s.spellName })))
      .sort((a, b) => a.spellName.localeCompare(b.spellName));

    if (unpinnedSpells.length > 0) {
      html += `<optgroup label="Spells (${escapeHtml(casterClass)})">`;
      unpinnedSpells.forEach(s => {
        const entry: QuickActionEntry = s.level
          ? { kind: 'spell', casterClass, spellName: s.spellName, level: s.level }
          : { kind: 'spell', casterClass, spellName: s.spellName };
        const value = escapeHtml(JSON.stringify(entry));
        html += `<option value="${value}">${escapeHtml(s.spellName)}</option>`;
      });
      html += '</optgroup>';
    }
  });

  return html;
}

export function renderQuickActionsUI(): void {
  const listEl = document.getElementById('quickActionsList');
  const addSelect = document.getElementById('quickActionAddSelect') as HTMLSelectElement | null;
  if (!listEl && !addSelect) return;

  const entries = getQuickActions();
  const pinnedKeys = new Set(entries.map(quickActionKey));

  if (addSelect) {
    addSelect.innerHTML = buildAddSelectOptionsHtml(pinnedKeys);
  }

  if (!listEl) return;

  if (entries.length === 0) {
    listEl.innerHTML = '<span class="quick-actions-empty">No quick actions pinned. Use "+ Pin Action / Spell..." or ☆ in the Actions tab.</span>';
    return;
  }

  listEl.innerHTML = entries.map((entry, idx) => {
    const state = resolveQuickActionState(entry);
    const kindClass = entry.kind === 'spell' ? ' quick-action-spell' : '';
    const activeClass = state.isActive ? ' quick-action-active' : '';
    const disabledClass = state.disabled ? ' quick-action-disabled' : '';
    const badgeHtml = state.badge ? `<span class="quick-action-badge">${escapeHtml(state.badge)}</span>` : '';
    const disabledAttr = state.disabled ? ' disabled' : '';

    return `
      <div class="quick-action-pill${kindClass}${activeClass}${disabledClass}" data-quick-index="${idx}">
        <button type="button" class="quick-action-trigger" title="${escapeHtml(state.title)}" onclick="triggerQuickAction(${idx}, this)"${disabledAttr}>
          <span class="quick-action-label">${escapeHtml(state.label)}</span>
          ${badgeHtml}
        </button>
        <button type="button" class="quick-action-remove" title="Remove ${escapeHtml(state.label)} from Quick Actions" aria-label="Remove ${escapeHtml(state.label)}" onclick="removeQuickActionAt(${idx})">×</button>
      </div>
    `;
  }).join('');
}
