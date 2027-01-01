import { characterRep } from '../state';
import { onCharacterRepresentation } from '../character_script';
import { checkActionCostWithPrompt, consumeActionCost, ActionCostType } from '../round_actions';
import { SpellSlotData } from '../../../server/character/common_types';

let currentSlotData: SpellSlotData | null = null;

export function getCurrentSlotData(): SpellSlotData | null {
  return currentSlotData;
}

export function getSpellInfo(className: string, spellName: string): {
  range: string | null;
  rangeText?: string | null;
  target: string | null;
  targetText?: string | null;
  maxTargets?: number | null;
  durationText?: string | null;
  sr?: boolean | null;
  requiresWeaponSelection?: boolean;
  school?: string | null;
  savingThrow?: string | null;
  saveDc?: number | null;
  saveDcString?: string | null;
} {
  if (!characterRep || !characterRep.spellCasting || !characterRep.spellCasting.classSpellCastingData) {
    return { range: null, target: null, requiresWeaponSelection: false };
  }
  const casterClassData = characterRep.spellCasting.classSpellCastingData.find((c: any) => c.className === className);
  if (!casterClassData) {
    return { range: null, target: null, requiresWeaponSelection: false };
  }

  // Check preparedSpells
  if (casterClassData.preparedSpells) {
    for (const lvl of Object.keys(casterClassData.preparedSpells)) {
      const spellEntry = casterClassData.preparedSpells[lvl]?.find((s: any) => s.spell === spellName);
      if (spellEntry && (spellEntry.range || spellEntry.target || spellEntry.saveDc || spellEntry.school)) {
        return {
          range: spellEntry.range || null,
          rangeText: spellEntry.rangeText || null,
          target: spellEntry.target || null,
          targetText: spellEntry.targetText || null,
          maxTargets: typeof spellEntry.maxTargets === 'number' ? spellEntry.maxTargets : null,
          durationText: spellEntry.durationText || null,
          sr: typeof spellEntry.sr === 'boolean' ? spellEntry.sr : null,
          requiresWeaponSelection: Boolean(spellEntry.requiresWeaponSelection),
          school: spellEntry.school || null,
          savingThrow: spellEntry.savingThrow || null,
          saveDc: typeof spellEntry.saveDc === 'number' ? spellEntry.saveDc : null,
          saveDcString: spellEntry.saveDcString || null
        };
      }
    }
  }

  // Check knownSpells
  if (casterClassData.knownSpells) {
    for (const lvl of Object.keys(casterClassData.knownSpells)) {
      const spellEntry = casterClassData.knownSpells[lvl]?.find((s: any) => (typeof s === 'string' ? s : s.spellName) === spellName);
      if (spellEntry && (spellEntry.range || spellEntry.target || spellEntry.saveDc || spellEntry.school)) {
        return {
          range: spellEntry.range || null,
          rangeText: spellEntry.rangeText || null,
          target: spellEntry.target || null,
          targetText: spellEntry.targetText || null,
          maxTargets: typeof spellEntry.maxTargets === 'number' ? spellEntry.maxTargets : null,
          durationText: spellEntry.durationText || null,
          sr: typeof spellEntry.sr === 'boolean' ? spellEntry.sr : null,
          requiresWeaponSelection: Boolean(spellEntry.requiresWeaponSelection),
          school: spellEntry.school || null,
          savingThrow: spellEntry.savingThrow || null,
          saveDc: typeof spellEntry.saveDc === 'number' ? spellEntry.saveDc : null,
          saveDcString: spellEntry.saveDcString || null
        };
      }
    }
  }

  return { range: null, target: null, requiresWeaponSelection: spellName === 'Keen Edge' };
}

export function renderWeaponTargetSelector(): string {
  const weapons = (characterRep?.weapons || []).filter((w: any) => w.name && w.name !== 'Unarmed');
  if (weapons.length === 0) return '';

  const options = weapons
    .map((w: any) => `<option value="${w.name}" ${w.isPreferred ? 'selected' : ''}>${w.name}</option>`)
    .join('');

  return `
    <div class="spell-weapon-selector-container" style="margin-top: 8px;">
      <label class="spell-targets-title">Target Weapon (Battle Gear):</label>
      <div class="spell-dropdown" style="margin-top: 4px;">
        <select id="spellWeaponSelect">${options}</select>
      </div>
    </div>
  `;
}

export function hasAvailableSpontaneousSlotAtLevel(className: string, targetLevel: number): boolean {
  if (isNaN(targetLevel) || targetLevel < 0 || targetLevel > 9) return false;
  const casterClassData = characterRep?.spellCasting?.classSpellCastingData?.find((c: any) => c.className === className);
  const levelSlots = casterClassData?.preparedSpells?.[String(targetLevel)];
  if (!Array.isArray(levelSlots) || levelSlots.length === 0) return false;
  return levelSlots.some((s: any) => !s.used);
}

export function renderMetamagicSelector(slotLevel: number | string, casterClassName?: string): string {
  if (slotLevel === 'songs') return '';
  const availableMetamagic: Array<{ tag: string; featName: string; slotAdjustment: number }> =
    (characterRep?.spellCasting as any)?.availableMetamagic || [];
  if (!Array.isArray(availableMetamagic) || availableMetamagic.length === 0) return '';

  const baseLevel = typeof slotLevel === 'number' ? slotLevel : parseInt(String(slotLevel), 10);
  const className = casterClassName || getCurrentSpellcastingClass();

  const optionsHtml = availableMetamagic.map(m => {
    const targetLevel = baseLevel + m.slotAdjustment;
    const canUse = !isNaN(baseLevel) && hasAvailableSpontaneousSlotAtLevel(className, targetLevel);
    const labelText = canUse
      ? `${m.tag} (+${m.slotAdjustment} lvl → lvl ${targetLevel})`
      : `${m.tag} (+${m.slotAdjustment} lvl — no lvl ${targetLevel} slots)`;
    return `
    <label class="spell-target-option${canUse ? '' : ' disabled'}">
      <input type="checkbox" name="spellMetamagic" value="${m.tag}" data-adjustment="${m.slotAdjustment}"${canUse ? '' : ' disabled'}>
      ${labelText}
    </label>
  `;
  }).join('');

  return `
    <div class="spell-metamagic-container" style="margin-top: 8px;">
      <label class="spell-targets-title">Apply Metamagic:</label>
      <div class="spell-targets-list">
        ${optionsHtml}
      </div>
    </div>
  `;
}

export function renderSpontaneousConversionSelector(slotData: any): string {
  if (slotData.preparation === 'Spontaneous' || slotData.isDomain || slotData.isUsed || slotData.isValid === false) {
    return '';
  }
  const className = slotData.casterClass || slotData.casterClassName;
  const casterClassData = characterRep?.spellCasting?.classSpellCastingData?.find((c: any) => c.className === className);
  const levelKey = String(slotData.level);
  const levelSlots = casterClassData?.preparedSpells?.[levelKey];
  const slotEntry = Array.isArray(levelSlots) ? levelSlots[slotData.slot] || levelSlots[0] : null;
  const conversionOptions: string[] = slotEntry?.spontaneousConversionOptions || [];

  if (!Array.isArray(conversionOptions) || conversionOptions.length === 0) {
    return '';
  }

  const optionsHtml = conversionOptions
    .map(sp => `<option value="${sp}">Convert to ${sp}</option>`)
    .join('');

  return `
    <div class="spell-conversion-container" style="margin-top: 8px;">
      <label class="spell-targets-title">Spontaneous Conversion:</label>
      <div class="spell-dropdown" style="margin-top: 4px;">
        <select id="spontaneousConvertSelect">
          <option value="">Cast prepared (${slotData.spell})</option>
          ${optionsHtml}
        </select>
      </div>
    </div>
  `;
}

/**
 * Renders target selection options based on SpellTarget enum.
 */
export function renderTargetSelector(
  targetType: string | null,
  maxTargets?: number | null,
  targetText?: string | null
): string {
  if (!targetType) return '';

  const partyMembers: string[] = (characterRep?.partyMembers || []) as string[];
  const selfNickname = characterRep?.partyNickname || characterRep?.name || 'Self';
  const otherMembers = partyMembers.filter(m => m !== selfNickname && m !== 'Self' && m !== characterRep?.name);

  if (targetType === 'Self') {
    return `
      <div class="spell-targets-container" data-target-type="Self">
        <label class="spell-targets-title">Target:</label>
        <div class="spell-targets-list">
          <label class="spell-target-option disabled">
            <input type="checkbox" name="spellTarget" value="Self" checked disabled>
            Self
          </label>
        </div>
      </div>
    `;
  }

  if (targetType === 'OneCreature' || targetType === 'OneAlly') {
    return `
      <div class="spell-targets-container" data-target-type="${targetType}">
        <label class="spell-targets-title">Target (Select 1):</label>
        <div class="spell-targets-list">
          <label class="spell-target-option">
            <input type="radio" name="spellTarget" value="Self">
            Self
          </label>
          ${otherMembers.map(m => `
            <label class="spell-target-option">
              <input type="radio" name="spellTarget" value="${m}">
              ${m}
            </label>
          `).join('')}
        </div>
      </div>
    `;
  }

  if (targetType === 'MultipleCreatures' || targetType === 'Party') {
    const hasMaxCap = typeof maxTargets === 'number' && maxTargets > 0;
    const allCheckboxHtml = otherMembers.length > 0 && (!hasMaxCap || (1 + otherMembers.length) <= maxTargets)
      ? `
          <label class="spell-target-option spell-target-all-option">
            <input type="checkbox" name="spellTargetAll" value="All">
            <strong>All</strong>
          </label>
        `
      : '';
    const titleLabel = hasMaxCap ? `Targets (up to ${maxTargets}):` : 'Targets:';
    const maxAttr = hasMaxCap ? ` data-max-targets="${maxTargets}"` : '';
    return `
      <div class="spell-targets-container" data-target-type="${targetType}"${maxAttr}>
        <label class="spell-targets-title">${titleLabel}</label>
        <div class="spell-targets-list">
          ${allCheckboxHtml}
          <label class="spell-target-option">
            <input type="checkbox" name="spellTarget" value="Self">
            Self
          </label>
          ${otherMembers.map(m => `
            <label class="spell-target-option">
              <input type="checkbox" name="spellTarget" value="${m}">
              ${m}
            </label>
          `).join('')}
        </div>
      </div>
    `;
  }

  // Area, Object, Special
  return `
    <div class="spell-targets-container" data-target-type="${targetType}">
      <div class="spell-target-note"><strong>Target:</strong> ${targetText || targetType}</div>
    </div>
  `;
}

/**
 * Validates whether current target selection satisfies the spell's target requirements.
 */
export function isTargetSelectionValid(popup: HTMLElement, targetType?: string | null): boolean {
  const container = popup.querySelector('.spell-targets-container') as HTMLElement | null;
  if (!targetType) {
    targetType = container?.dataset.targetType || null;
  }

  if (!targetType || targetType === 'Self' || targetType === 'Area' || targetType === 'Object' || targetType === 'Special') {
    return true;
  }

  if (targetType === 'OneCreature' || targetType === 'OneAlly') {
    const checked = popup.querySelector('input[name="spellTarget"]:checked');
    return !!checked;
  }

  if (targetType === 'MultipleCreatures' || targetType === 'Party') {
    const checked = popup.querySelectorAll('input[name="spellTarget"]:checked');
    if (checked.length === 0) return false;
    const rawMax = container?.dataset.maxTargets;
    if (rawMax) {
      const maxCap = parseInt(rawMax, 10);
      if (!isNaN(maxCap) && maxCap > 0 && checked.length > maxCap) {
        return false;
      }
    }
    return true;
  }

  return true;
}

/**
 * @param {HTMLElement} targetElement - The target element that was clicked
 * @param {UISlotData} uiSlotData - The slot data
*/
export function showSpellPopup(targetElement, uiSlotData) {
  // Hide any existing popup
  hideSpellPopup();

  // Store slot data globally for access in prepareSpell/castSpell
  const poolKey = uiSlotData.poolKey || (uiSlotData.isDomain ? 'domain' : '');
  const slotData: any = {
    casterClassName: uiSlotData.casterClass,
    spellLevel: String(uiSlotData.level) + (poolKey ? ` - ${poolKey}` : ''),
    slotIndex: uiSlotData.slot
  };

  // If it's a cast menu, also store the spell name, range, and target
  if (!uiSlotData.isEmpty) {
    const spellInfo = getSpellInfo(uiSlotData.casterClass, uiSlotData.spell);
    uiSlotData.range = spellInfo.range;
    uiSlotData.rangeText = spellInfo.rangeText || null;
    uiSlotData.target = spellInfo.target;
    uiSlotData.targetText = spellInfo.targetText || null;
    uiSlotData.maxTargets = typeof spellInfo.maxTargets === 'number' ? spellInfo.maxTargets : null;
    uiSlotData.durationText = spellInfo.durationText || null;
    uiSlotData.sr = typeof spellInfo.sr === 'boolean' ? spellInfo.sr : null;
    uiSlotData.requiresWeaponSelection = spellInfo.requiresWeaponSelection;
    uiSlotData.school = spellInfo.school;
    uiSlotData.savingThrow = spellInfo.savingThrow;
    uiSlotData.saveDc = spellInfo.saveDc;
    uiSlotData.saveDcString = spellInfo.saveDcString;
    slotData.spellName = uiSlotData.spell;
    slotData.isValid = uiSlotData.isValid;
    slotData.range = spellInfo.range;
    slotData.target = spellInfo.target;
    slotData.requiresWeaponSelection = spellInfo.requiresWeaponSelection;
  }

  currentSlotData = slotData;
  // Create overlay
  const overlay = document.createElement('div');
  overlay.className = 'spell-popup-overlay show';
  document.body.appendChild(overlay);

  // Create popup
  const popup = document.createElement('div');
  popup.className = 'spell-popup show';

  if (uiSlotData.isEmpty) {
    if (uiSlotData.preparation === 'Spontaneous') {
      // Empty slot for Spontaneous caster - show spontaneous cast menu
      popup.innerHTML = createSpontaneousCastMenu(uiSlotData);
    } else {
      // Empty slot for Prepared caster - show prepare menu
      popup.innerHTML = createPrepareMenu(uiSlotData);
    }
  } else {
    // Filled slot - show cast menu
    popup.innerHTML = createCastMenu(uiSlotData);
  }

  document.body.appendChild(popup);

  // Position popup near the clicked element
  positionPopup(popup, targetElement);

  // Add event listeners
  setupPopupEventListeners(popup, uiSlotData);
}

function formatPoolLabel(slotData: any): string {
  const poolKey = (slotData?.poolKey || (slotData?.isDomain ? 'domain' : '')).trim();
  if (!poolKey) return '';
  return ' ' + poolKey.charAt(0).toUpperCase() + poolKey.slice(1);
}

export function createPrepareMenu(slotData) {
  const maxLevel = slotData.level;
  const className = getCurrentSpellcastingClass();
  const poolLabel = formatPoolLabel(slotData);

  return `
        <h3>Prepare Spell - Level ${slotData.level}${poolLabel}</h3>
        <div class="spell-info">
            <strong>Slot:</strong> Level ${slotData.level}${poolLabel} - Slot ${slotData.slot}
        </div>
        
        <div class="level-filters">
            <h4>Filter by Level:</h4>
            <div class="filter-checkboxes">
                ${Array.from({ length: maxLevel + 1 }, (_, i) => {
    // Skip level 0 for domain slots
    if (slotData.isDomain && i === 0) {
      return '';
    }
    return `
                        <label class="filter-checkbox">
                            <input type="checkbox" value="${i}" ${i === maxLevel ? 'checked' : ''}>
                            Level ${i}
                        </label>
                    `;
  }).join('')}
            </div>
        </div>
        
        <div class="spell-dropdown">
            <select id="spellSelect">
                <option value="">Select a spell...</option>
                ${generateSpellOptions(className, slotData.level, slotData.isDomain, [slotData.level])}
            </select>
        </div>
        
        <div class="spell-actions">
            <button class="spell-button cancel" onclick="window.hideSpellPopup()">Cancel</button>
            <button class="spell-button prepare disabled" onclick="window.prepareSpell()" disabled>Prepare</button>
        </div>
    `;
}

export function createSpontaneousCastMenu(slotData) {
  const maxLevel = isNaN(slotData.level) ? 0 : slotData.level; // fallback for non-numeric levels like 'songs'
  const className = getCurrentSpellcastingClass();

  const isSong = slotData.level === 'songs';
  const titleText = isSong ? 'Cast Song' : `Cast Spell - Level ${slotData.level}${slotData.isDomain ? ' Domain' : ''}`;
  const slotText = isSong ? `Use ${slotData.slot + 1}` : `Level ${slotData.level}${slotData.isDomain ? ' Domain' : ''} - Slot ${slotData.slot}`;
  const typeText = isSong ? 'Bardic Song' : 'Spontaneous';

  return `
        <h3>${titleText}</h3>
        <div class="spell-info">
            <strong>Slot:</strong> ${slotText}
            <br><strong>Type:</strong> ${typeText}
            <div id="spontaneousSpellDetails" style="display:none; margin-top: 4px;">
              <strong>Range:</strong> <span id="spontaneousRangeText">-</span>
              <br><strong>Target:</strong> <span id="spontaneousTargetText">-</span>
            </div>
        </div>
        
        <div class="level-filters" ${isSong ? 'style="display:none;"' : ''}>
            <h4>Filter by Level:</h4>
            <div class="filter-checkboxes">
                ${Array.from({ length: maxLevel + 1 }, (_, i) => {
    // Skip level 0 for domain slots
    if (slotData.isDomain && i === 0) {
      return '';
    }
    return `
                        <label class="filter-checkbox">
                            <input type="checkbox" value="${i}" ${i === maxLevel ? 'checked' : ''}>
                            Level ${i}
                        </label>
                    `;
  }).join('')}
            </div>
        </div>
        
        <div class="spell-dropdown">
            <select id="spellSelect">
                <option value="">Select a spell...</option>
                ${generateSpellOptions(className, slotData.level, slotData.isDomain, [slotData.level])}
            </select>
        </div>

        ${!isSong ? renderMetamagicSelector(slotData.level, className) : ''}
        <div id="spellTargetContainer"></div>
        
        <div class="spell-actions">
            <button class="spell-button cancel" onclick="window.hideSpellPopup()">Cancel</button>
            <button class="spell-button cast disabled" onclick="window.castSpell()" disabled>Cast</button>
        </div>
    `;
}

export function createCastMenu(slotData) {
  const isUsed = slotData.isUsed || false;
  const isValid = slotData.isValid !== false;

  if (slotData.casterClassName === 'Actions' || slotData.casterClass === 'Actions') {
    const actionMetadata = (characterRep as any).actionsMetadata?.[slotData.spell];
    const actionTarget = actionMetadata?.target;
    const targetHtml = actionTarget ? renderTargetSelector(actionTarget) : '';
    const hasSacrificeSlotsConfig = Array.isArray(actionMetadata?.eligibleSacrificeSlots);
    const sacrificeSlots: any[] = hasSacrificeSlotsConfig ? actionMetadata.eligibleSacrificeSlots : [];
    const usesRemaining = typeof actionMetadata?.usesRemaining === 'number' ? actionMetadata.usesRemaining : null;
    const maxUses = typeof actionMetadata?.maxUses === 'number' ? actionMetadata.maxUses : null;

    let sacrificeHtml = '';
    if (hasSacrificeSlotsConfig) {
      if (sacrificeSlots.length > 0) {
        const options = sacrificeSlots
          .map((s: any) => `<option value="${s.key}">${s.label}</option>`)
          .join('');
        sacrificeHtml = `
          <div class="spell-sacrifice-selector-container" style="margin-top: 8px;">
            <label class="spell-targets-title">Sacrifice 3rd+ Level Spell / Slot:</label>
            <div class="spell-dropdown" style="margin-top: 4px;">
              <select id="sacrificeSlotSelect">${options}</select>
            </div>
          </div>
        `;
      } else {
        sacrificeHtml = `
          <div class="spell-sacrifice-selector-container" style="margin-top: 8px; color: #dc3545; font-weight: bold;">
            Requires an unused 3rd-level or higher prepared spell or spell slot.
          </div>
        `;
      }
    }

    const usesInfoHtml = (usesRemaining !== null && maxUses !== null)
      ? `<br><strong>Daily Uses Remaining:</strong> ${usesRemaining}/${maxUses}`
      : '';

    const targetInitiallyValid = (!actionTarget || actionTarget === 'Self' || actionTarget === 'Area' || actionTarget === 'Object' || actionTarget === 'Special')
      && (!hasSacrificeSlotsConfig || sacrificeSlots.length > 0)
      && (usesRemaining === null || usesRemaining > 0);
    const canReactivate = Boolean(actionTarget) || hasSacrificeSlotsConfig;

    let statusText = '';
    if (usesRemaining !== null && usesRemaining <= 0) {
      statusText = '<br><strong>Status:</strong> <span style="color: #dc3545; font-weight: bold;">No daily uses remaining</span>';
    } else if (isUsed && !hasSacrificeSlotsConfig) {
      statusText = '<br><strong>Status:</strong> <span style="color: var(--text-muted); text-decoration: line-through;">Active</span>';
    } else if (!isValid) {
      statusText = '<br><strong>Status:</strong> <span style="color: #dc3545; font-weight: bold;">No uses remaining</span>';
    }

    const isBtnDisabled = (isUsed && !canReactivate) || !isValid || !targetInitiallyValid;
    const actionDisabled = isBtnDisabled ? 'disabled' : '';
    const actionClass = isBtnDisabled ? 'spell-button cast disabled' : 'spell-button cast';

    return `
          <h3>Use Action</h3>
          <div class="spell-info">
              <strong>Action:</strong> ${slotData.spell}
              ${usesInfoHtml}
              ${statusText}
          </div>

          <div id="spellTargetContainer">${targetHtml}${sacrificeHtml}</div>
          
          <div class="spell-actions">
              <button class="spell-button cancel" onclick="window.hideSpellPopup()">Cancel</button>
              <button class="${actionClass}" onclick="window.useAction()" ${actionDisabled}>Use</button>
          </div>
      `;
  }

  let statusText = '';
  if (isUsed) {
    const usedLabel = slotData.preparation === 'Spontaneous' ? 'No slots remaining' : 'Used';
    statusText = `<br><strong>Status:</strong> <span style="color: var(--text-muted); text-decoration: line-through;">${usedLabel}</span>`;
  } else if (!isValid) {
    statusText = '<br><strong>Status:</strong> <span style="color: #dc3545; font-weight: bold;">Invalid</span>';
  }

  const range = slotData.rangeText || slotData.range || 'N/A';
  const target = slotData.targetText || slotData.target || 'N/A';
  const targetHtml = renderTargetSelector(slotData.target, slotData.maxTargets, slotData.targetText);
  const weaponHtml = slotData.requiresWeaponSelection ? renderWeaponTargetSelector() : '';
  const metamagicHtml = (slotData.preparation === 'Spontaneous' && !isUsed)
    ? renderMetamagicSelector(slotData.level, slotData.casterClass || slotData.casterClassName)
    : '';
  const conversionHtml = renderSpontaneousConversionSelector(slotData);
  const targetInitiallyValid = (!slotData.target || slotData.target === 'Self' || slotData.target === 'Area' || slotData.target === 'Object' || slotData.target === 'Special');

  const castButtonDisabled = (isUsed || !isValid || !targetInitiallyValid) ? 'disabled' : '';
  const castButtonClass = (isUsed || !isValid || !targetInitiallyValid) ? 'spell-button cast disabled' : 'spell-button cast';
  const slotLineHtml = slotData.preparation === 'Spontaneous' ? '' : `<br><strong>Slot:</strong> ${slotData.slot}`;
  const schoolLineHtml = slotData.school ? `<br><strong>School:</strong> ${slotData.school}` : '';
  const durationLineHtml = slotData.durationText ? `<br><strong>Duration:</strong> ${slotData.durationText}` : '';
  const saveDcLineHtml = (typeof slotData.saveDc === 'number')
    ? `<br><strong>Save DC:</strong> <span title="${(slotData.saveDcString || '').replace(/"/g, '&quot;')}">${slotData.saveDc}${slotData.savingThrow ? ` (${slotData.savingThrow})` : ''}</span>`
    : '';
  const srLineHtml = (typeof slotData.sr === 'boolean') ? `<br><strong>SR:</strong> ${slotData.sr ? 'Yes' : 'No'}` : '';

  const poolLabel = formatPoolLabel(slotData);
  return `
        <h3>Cast Spell</h3>
        <div class="spell-info">
            <strong>Spell:</strong> ${slotData.spell}
            ${schoolLineHtml}
            <br><strong>Level:</strong> ${slotData.level}${poolLabel}
            ${slotLineHtml}
            <br><strong>Range:</strong> ${range}
            <br><strong>Target:</strong> ${target}
            ${durationLineHtml}
            ${saveDcLineHtml}
            ${srLineHtml}
            ${statusText}
        </div>

        ${conversionHtml}
        ${metamagicHtml}
        ${targetHtml}
        ${weaponHtml}
        
        <div class="spell-actions">
            <button class="spell-button cancel" onclick="window.hideSpellPopup()">Cancel</button>
            <button class="${castButtonClass}" onclick="window.castSpell()" ${castButtonDisabled}>Cast</button>
        </div>
    `;
}

export function generateSpellOptions(className, maxLevel, isDomain, selectedLevels = null) {
  if (!characterRep || !characterRep.spellCasting || !characterRep.spellCasting.classSpellCastingData) {
    return '<option value="">No spells available</option>';
  }

  const casterClassData = characterRep.spellCasting.classSpellCastingData.find(c => c.className === className);
  if (!casterClassData || !casterClassData.knownSpells) {
    return '<option value="">No spells available</option>';
  }

  if (maxLevel === 'songs') {
    const spells = casterClassData.knownSpells['songs'] || [];
    const sortedSpells = [...spells].sort((a, b) => {
      const nameA = typeof a === 'string' ? a : a.spellName;
      const nameB = typeof b === 'string' ? b : b.spellName;
      return nameA.localeCompare(nameB);
    });

    const songOptions = sortedSpells.map(entry => {
      let spellName = '';
      let isValid = true;
      if (typeof entry === 'string') {
        spellName = entry;
      } else {
        spellName = entry.spellName;
        isValid = entry.isValid !== false;
      }
      const style = isValid ? '' : ' style="color: #dc3545; font-weight: bold;"';
      const label = isValid ? spellName : `${spellName} (Invalid)`;
      return `<option value="${spellName}" data-level="songs" data-domain="${isDomain}"${style}>${label}</option>`;
    });
    return songOptions.join('');
  }

  // If no selectedLevels provided, show all levels from maxLevel down to 0
  if (!selectedLevels) {
    selectedLevels = Array.from({ length: (maxLevel as number) + 1 }, (_, i) => i);
  }

  const options = [];

  // Generate options from highest to lowest level, but only for selected levels
  for (let level = maxLevel; level >= 0; level--) {
    if (!selectedLevels.includes(level)) {
      continue; // Skip this level if not selected
    }

    // For domain slots, only show domain spells (level > 0) and skip level 0
    if (isDomain && level === 0) {
      continue; // Skip level 0 for domain slots
    }

    const levelKey = isDomain && level > 0 ? `${level} - domain` : level;
    const spells = casterClassData.knownSpells[levelKey] || [];

    if (spells.length > 0) {
      if (!isDomain) {
        const levelLabel = `Level ${level}`;
        options.push(`<optgroup label="${levelLabel}">`);
      }

      const sortedSpells = [...spells].sort((a, b) => {
        const nameA = typeof a === 'string' ? a : a.spellName;
        const nameB = typeof b === 'string' ? b : b.spellName;
        return nameA.localeCompare(nameB);
      });

      sortedSpells.forEach(entry => {
        let spellName = '';
        let isValid = true;
        if (typeof entry === 'string') {
          spellName = entry;
        } else {
          spellName = entry.spellName;
          isValid = entry.isValid !== false;
        }
        const style = isValid ? '' : ' style="color: #dc3545; font-weight: bold;"';
        const label = isValid ? spellName : `${spellName} (Invalid)`;
        options.push(`<option value="${spellName}" data-level="${level}" data-domain="${isDomain}"${style}>${label}</option>`);
      });

      if (!isDomain) {
        options.push('</optgroup>');
      }
    }
  }

  return options.join('');
}

export function setupPopupEventListeners(popup, slotData) {
  // Level filter checkboxes
  const checkboxes = popup.querySelectorAll('.filter-checkbox input[type="checkbox"]');
  checkboxes.forEach(checkbox => {
    checkbox.addEventListener('change', function () {
      updateSpellDropdown(popup, slotData);
    });
  });

  // Spell dropdown change
  const spellSelect = popup.querySelector('#spellSelect');
  if (spellSelect && spellSelect instanceof HTMLSelectElement) {
    spellSelect.addEventListener('change', function () {
      const className = getCurrentSpellcastingClass();
      const spellName = this.value;
      updatePrepareButton(popup, spellName);

      const info = getSpellInfo(className, spellName);
      const details = popup.querySelector('#spontaneousSpellDetails') as HTMLElement | null;
      const rangeText = popup.querySelector('#spontaneousRangeText');
      const targetText = popup.querySelector('#spontaneousTargetText');
      const targetContainer = popup.querySelector('#spellTargetContainer') as HTMLElement | null;

      if (spellName && details && rangeText && targetText && targetContainer) {
        details.style.display = 'block';
        rangeText.textContent = info.range || 'N/A';
        targetText.textContent = info.target || 'N/A';
        const weaponHtml = info.requiresWeaponSelection ? renderWeaponTargetSelector() : '';
        targetContainer.innerHTML = renderTargetSelector(info.target) + weaponHtml;
        targetContainer.dataset.targetType = info.target || '';
      } else if (details && targetContainer) {
        details.style.display = 'none';
        targetContainer.innerHTML = '';
        targetContainer.dataset.targetType = '';
      }
      updateCastButton(popup, spellName, info.target);
    });
  }

  // Target radio / checkbox changes (including "All" toggle for Party / MultipleCreatures)
  popup.addEventListener('change', function (event: Event) {
    const target = event.target as HTMLInputElement | null;
    if (!target) return;

    if (target.matches('input[name="spellTargetAll"]')) {
      const memberCheckboxes = popup.querySelectorAll('input[name="spellTarget"]');
      memberCheckboxes.forEach((cb: HTMLInputElement) => {
        if (!cb.disabled) {
          cb.checked = target.checked;
        }
      });
      target.indeterminate = false;
      updateCastButton(popup);
      return;
    }

    if (target.matches('input[name="spellTarget"]')) {
      const allCheckbox = popup.querySelector('input[name="spellTargetAll"]') as HTMLInputElement | null;
      if (allCheckbox) {
        const memberCheckboxes = Array.from(popup.querySelectorAll('input[name="spellTarget"]')) as HTMLInputElement[];
        const checkedCount = memberCheckboxes.filter(cb => cb.checked).length;
        allCheckbox.checked = memberCheckboxes.length > 0 && checkedCount === memberCheckboxes.length;
        allCheckbox.indeterminate = checkedCount > 0 && checkedCount < memberCheckboxes.length;
      }
      updateCastButton(popup);
    }
    if (target.matches('input[name="spellMetamagic"]')) {
      updateCastButton(popup);
    }
  });
}

export function updateSpellDropdown(popup, slotData) {
  const checkboxes = popup.querySelectorAll('.filter-checkbox input[type="checkbox"]:checked');
  const selectedLevels = Array.from(checkboxes).map(cb => parseInt((cb as HTMLInputElement).value));

  const spellSelect = popup.querySelector('#spellSelect');
  if (!spellSelect) return;

  // Clear existing options except the first one
  spellSelect.innerHTML = '<option value="">Select a spell...</option>';

  const className = getCurrentSpellcastingClass();
  if (!characterRep || !characterRep.spellCasting || !characterRep.spellCasting.classSpellCastingData) {
    return;
  }

  const casterClassData = characterRep.spellCasting.classSpellCastingData.find(c => c.className === className);
  if (!casterClassData || !casterClassData.knownSpells) {
    return;
  }

  spellSelect.innerHTML = '<option value="">Select a spell...</option>' + generateSpellOptions(className, slotData.level, slotData.isDomain, selectedLevels);
  updatePrepareButton(popup, '');
  updateCastButton(popup, '');
}

export function updatePrepareButton(popup, selectedSpell) {
  const prepareButton = popup.querySelector('.spell-button.prepare');
  if (prepareButton) {
    const isDisabled = !selectedSpell;
    prepareButton.disabled = isDisabled;

    if (isDisabled) {
      prepareButton.classList.add('disabled');
      prepareButton.style.opacity = '0.5';
    } else {
      prepareButton.classList.remove('disabled');
      prepareButton.style.opacity = '1';
    }
  }
}

export function updateCastButton(popup: HTMLElement, selectedSpell?: string, targetType?: string | null) {
  const castButton = popup.querySelector('.spell-button.cast') as HTMLButtonElement | null;
  if (!castButton) return;

  let spell = selectedSpell;
  if (spell === undefined) {
    const spellSelect = popup.querySelector('#spellSelect') as HTMLSelectElement | null;
    spell = spellSelect ? spellSelect.value : (currentSlotData?.spellName || '');
  }

  let tType = targetType;
  if (tType === undefined) {
    const targetContainer = popup.querySelector('.spell-targets-container') as HTMLElement | null;
    tType = targetContainer?.dataset.targetType || currentSlotData?.target || null;
  }

  const hasSpell = !!spell;
  const targetValid = isTargetSelectionValid(popup, tType);
  const isUsed = currentSlotData?.isUsed || false;
  const isValid = currentSlotData?.isValid !== false;

  let metamagicSlotValid = true;
  const checkedMetamagic = popup.querySelectorAll('input[name="spellMetamagic"]:checked');
  if (checkedMetamagic && checkedMetamagic.length > 0 && currentSlotData) {
    const baseLevel = parseInt(String(currentSlotData.spellLevel), 10);
    const totalAdj = Array.from(checkedMetamagic).reduce((sum, el: any) => sum + (parseInt(el.dataset?.adjustment || '0', 10) || 0), 0);
    if (!isNaN(baseLevel) && totalAdj > 0) {
      metamagicSlotValid = hasAvailableSpontaneousSlotAtLevel(currentSlotData.casterClassName, baseLevel + totalAdj);
    }
  }

  const isDisabled = !hasSpell || !targetValid || isUsed || !isValid || !metamagicSlotValid;
  castButton.disabled = isDisabled;

  if (isDisabled) {
    castButton.classList.add('disabled');
  } else {
    castButton.classList.remove('disabled');
  }
}

export function getCurrentSpellcastingClass() {
  // Get the class name from the current slot data if available
  if (currentSlotData && currentSlotData.casterClassName) {
    return currentSlotData.casterClassName;
  }

  // Fallback to first available spellcasting class
  if (characterRep && characterRep.spellCasting && characterRep.spellCasting.classSpellCastingData) {
    return characterRep.spellCasting.classSpellCastingData[0]?.className || 'Cleric';
  }
  return 'Cleric';
}

let activePopupResizeHandler: (() => void) | null = null;

function clearPopupResizeListener() {
  if (activePopupResizeHandler && typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
    window.removeEventListener('resize', activePopupResizeHandler);
    window.removeEventListener('orientationchange', activePopupResizeHandler);
  }
  activePopupResizeHandler = null;
}

export function positionPopup(popup: HTMLElement, targetElement?: HTMLElement | null) {
  const applyPosition = () => {
    const margin = 10;
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    // On mobile viewports (portrait or landscape) or when no target is given,
    // use CSS viewport centering so orientation changes and dynamic content stay centered.
    if (!targetElement || viewportWidth <= 640 || viewportHeight <= 500) {
      popup.style.left = '50%';
      popup.style.top = '50%';
      popup.style.transform = 'translate(-50%, -50%)';
      return;
    }

    popup.style.transform = '';
    const popupRect = popup.getBoundingClientRect();
    const popupWidth = Math.min(popupRect.width, Math.max(0, viewportWidth - margin * 2));
    const popupHeight = Math.min(popupRect.height, Math.max(0, viewportHeight - margin * 2));
    const rect = targetElement.getBoundingClientRect();

    // Prefer right of target, then left of target, otherwise center horizontally
    let left: number;
    if (rect.right + margin + popupWidth <= viewportWidth - margin) {
      left = rect.right + margin;
    } else if (rect.left - margin - popupWidth >= margin) {
      left = rect.left - popupWidth - margin;
    } else {
      left = (viewportWidth - popupWidth) / 2;
    }

    // Position vertically centered with the target element
    let top = rect.top + (rect.height - popupHeight) / 2;

    // Always clamp strictly inside the viewport bounds
    const maxLeft = Math.max(margin, viewportWidth - popupWidth - margin);
    const maxTop = Math.max(margin, viewportHeight - popupHeight - margin);
    left = Math.min(Math.max(left, margin), maxLeft);
    top = Math.min(Math.max(top, margin), maxTop);

    popup.style.left = `${Math.round(left)}px`;
    popup.style.top = `${Math.round(top)}px`;
  };

  applyPosition();

  clearPopupResizeListener();
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    activePopupResizeHandler = applyPosition;
    window.addEventListener('resize', activePopupResizeHandler);
    window.addEventListener('orientationchange', activePopupResizeHandler);
  }
}

export function hideSpellPopup() {
  clearPopupResizeListener();
  const overlay = document.querySelector('.spell-popup-overlay');
  const popup = document.querySelector('.spell-popup');

  if (overlay) overlay.remove();
  if (popup) popup.remove();

  // Clear stored slot data
  currentSlotData = null;
}

/**
 * Prepares a spell for a character
 */
export function prepareSpell() {
  // Get the current popup and extract slot data
  const popup = document.querySelector('.spell-popup');
  if (!popup) {
    console.error('No popup found');
    return;
  }

  // Get the selected spell from the dropdown
  const spellSelect = popup.querySelector('#spellSelect');
  const selectedSpell = (spellSelect instanceof HTMLSelectElement) ? spellSelect.value : '';

  if (!selectedSpell) {
    console.error('No spell selected');
    return;
  }

  // Get the stored slot data
  const slotData = currentSlotData;

  if (!slotData) {
    console.error('No slot data available');
    return;
  }

  console.log('Preparing spell:', selectedSpell, 'for slot:', slotData);

  // Call server function to prepare the spell
  google.script.run
    .withSuccessHandler(onCharacterRepresentation)
    .withFailureHandler(function (error) {
      console.error('Error preparing spell:', error);
      alert('Error preparing spell: ' + error.message);
    })
    .OnPrepareSpell(characterRep.docId, slotData, selectedSpell);

  hideSpellPopup();
}

export function castSpell() {
  // Get the stored slot data (includes spellName for cast menus)
  const slotData = currentSlotData;

  if (!slotData) {
    console.error('No slot data available');
    return;
  }

  // Get the selected spell if it's a dropdown (Spontaneous cast)
  const popup = document.querySelector('.spell-popup') as HTMLElement | null;
  if (popup) {
    const spellSelect = popup.querySelector('#spellSelect');
    if (spellSelect && spellSelect instanceof HTMLSelectElement) {
      slotData.spellName = spellSelect.value;
    }
  }

  if (!slotData.spellName) {
    console.error('No spell name in slot data');
    return;
  }

  // Extract selected targets
  const checkedInputs = popup ? popup.querySelectorAll('input[name="spellTarget"]:checked') : [];
  const selectedTargets: string[] = [];
  checkedInputs.forEach((input: any) => {
    selectedTargets.push(input.value);
  });

  // If target is Self (disabled checkbox)
  if (selectedTargets.length === 0 && popup) {
    const disabledSelf = popup.querySelector('input[name="spellTarget"][value="Self"][disabled]');
    if (disabledSelf) {
      selectedTargets.push('Self');
    }
  }

  slotData.targets = selectedTargets;

  if (popup) {
    const weaponSelect = popup.querySelector('#spellWeaponSelect') as HTMLSelectElement | null;
    if (weaponSelect && weaponSelect.value) {
      slotData.targetWeapon = weaponSelect.value;
    }

    const convertSelect = popup.querySelector('#spontaneousConvertSelect') as HTMLSelectElement | null;
    if (convertSelect && convertSelect.value) {
      slotData.spontaneousConvertTo = convertSelect.value;
    }

    const metamagicChecked = popup.querySelectorAll('input[name="spellMetamagic"]:checked');
    if (metamagicChecked && metamagicChecked.length > 0) {
      slotData.metamagicMods = Array.from(metamagicChecked).map((el: any) => el.value);
    }
  }

  if (!checkActionCostWithPrompt(characterRep.docId, 'standard')) {
    return;
  }

  console.log('Casting spell:', slotData.spellName, 'for slot:', slotData, 'targets:', slotData.targets);

  // Call server function to cast the spell
  google.script.run
    .withSuccessHandler((rep: any) => {
      consumeActionCost(characterRep.docId, slotData.spellName || 'Cast Spell', 'standard');
      onCharacterRepresentation(rep);
    })
    .withFailureHandler(function (error) {
      console.error('Error casting spell:', error);
      alert('Error casting spell: ' + error.message);
    })
    .OnCastSpell(characterRep.docId, slotData);

  hideSpellPopup();
}

