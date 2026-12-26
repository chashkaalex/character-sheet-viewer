import { characterRep } from '../state';
import { onCharacterRepresentation, addTooltip } from '../character_script';
import { checkActionCostWithPrompt, consumeActionCost, ActionCostType } from '../round_actions';
import { positionPopup, hideSpellPopup, getCurrentSlotData } from './spell_popup';
import { isQuickActionPinned } from '../dashboard/quick_actions';

let activeActionCategoryTab: string | null = null;

export function selectActionCategoryTab(category: string) {
  activeActionCategoryTab = category;
  const container = document.getElementById('generalActionsContainer');
  if (!container || typeof container.querySelectorAll !== 'function') return;

  container.querySelectorAll('.action-tab').forEach((tab: any) => {
    const isMatch = tab.getAttribute('data-action-tab') === category;
    if (tab.classList) {
      tab.classList.toggle('active', isMatch);
    }
  });

  container.querySelectorAll('.action-tab-panel').forEach((panel: any) => {
    const isMatch = panel.getAttribute('data-action-category') === category;
    if (panel.classList) {
      panel.classList.toggle('active', isMatch);
    }
  });
}


/**
 * Renders the categorized actions UI grids (General, Class, Feat, Stance, Item).
 */
export function renderGeneralActionsUI() {
  const container = document.getElementById('generalActionsContainer');
  if (!container) return;

  const collapsedIds = new Set<string>();
  if (typeof container.querySelectorAll === 'function') {
    container.querySelectorAll('.collapsed').forEach((el: any) => {
      if (el.id) collapsedIds.add(el.id);
    });
  }

  container.innerHTML = '';

  const maneuvers: Array<{ name: string; type: string; isReadied: boolean; isAvailable: boolean; isExpended: boolean }> =
    Array.isArray(characterRep?.maneuvers) ? characterRep.maneuvers : [];

  if (!characterRep || ((!characterRep.actions || characterRep.actions.length === 0) && maneuvers.length === 0)) {
    container.style.display = 'none';
    return;
  }

  container.style.display = 'block';

  const ACTION_SECTIONS: Array<{ category: string; title: string }> = (
    Array.isArray((characterRep as any).actionCategories) && (characterRep as any).actionCategories.length > 0
      ? (characterRep as any).actionCategories
      : [
        { category: 'general', title: 'General Actions' },
        { category: 'class', title: 'Class Actions' },
        { category: 'feat', title: 'Feat Actions' },
        { category: 'stance', title: 'Stances' },
        { category: 'item', title: 'Item Actions' }
      ]
  );

  const categorized: Record<string, string[]> = {};
  ACTION_SECTIONS.forEach(s => {
    categorized[s.category] = [];
  });

  if ((characterRep as any).categorizedActions) {
    for (const key of Object.keys(categorized)) {
      if (Array.isArray((characterRep as any).categorizedActions[key])) {
        categorized[key] = (characterRep as any).categorizedActions[key];
      }
    }
  } else {
    characterRep.actions.forEach(actionName => {
      const metadata = (characterRep as any).actionsMetadata && (characterRep as any).actionsMetadata[actionName];
      const cat = (metadata && metadata.category) || 'general';
      if (categorized[cat]) {
        categorized[cat].push(actionName);
      } else {
        categorized.general.push(actionName);
      }
    });
  }

  const nonEmptySections = ACTION_SECTIONS.filter(
    section => (categorized[section.category] || []).length > 0
  );

  // Insert Maneuvers tab right next to Stances when the character has maneuvers
  if (maneuvers.length > 0) {
    const stanceIdx = nonEmptySections.findIndex(s => s.category === 'stance');
    const maneuverSection = { category: 'maneuvers', title: 'Maneuvers' };
    if (stanceIdx !== -1) {
      nonEmptySections.splice(stanceIdx + 1, 0, maneuverSection);
    } else {
      nonEmptySections.push(maneuverSection);
    }
  }

  if (!activeActionCategoryTab || !nonEmptySections.some(s => s.category === activeActionCategoryTab)) {
    activeActionCategoryTab = nonEmptySections[0]?.category || null;
  }

  const isActionsCollapsed = collapsedIds.has('actionsSection');
  const actionsDiv = document.createElement('div');
  actionsDiv.id = 'actionsSection';
  actionsDiv.className = 'spellcasting-class' + (isActionsCollapsed ? ' collapsed' : '');

  let tabsHtml = '<div class="action-tabs">';
  let panelsHtml = '';
  let globalSlotIndex = 0;

  nonEmptySections.forEach(section => {
    const isActive = section.category === activeActionCategoryTab;

    if (section.category === 'maneuvers') {
      const readiedCount = maneuvers.filter(m => m.isReadied).length;
      const availableCount = maneuvers.filter(m => m.isAvailable && !m.isExpended).length;
      const hasExpended = maneuvers.some(m => m.isExpended);
      const totalCount = maneuvers.length;
      const maxReadied = characterRep.maneuverLimits?.maxReadied;
      const tabDenom = readiedCount > 0 ? readiedCount : totalCount;
      const readiedLabel = maxReadied ? `Readied: ${readiedCount}/${maxReadied}` : `Readied: ${readiedCount}/${totalCount}`;

      tabsHtml += `<span class="action-tab${isActive ? ' active' : ''}" data-action-tab="maneuvers" onclick="selectActionCategoryTab('maneuvers')">Maneuvers (${availableCount}/${tabDenom})</span>`;

      const recoverTitle = hasExpended ? 'Recover all expended maneuvers' : 'No expended maneuvers to recover';
      panelsHtml += `
        <div class="action-tab-panel${isActive ? ' active' : ''}" data-action-category="maneuvers">
          <div class="maneuver-header-bar">
            <span class="maneuver-summary">${readiedLabel} &middot; Available: ${availableCount}</span>
            <button type="button" class="replenish-button maneuver-recover-btn" title="${recoverTitle}" onclick="recoverManeuvers()"${hasExpended ? '' : ' disabled'}>Recover Maneuvers</button>
          </div>
          <div class="maneuver-grid">
      `;

      maneuvers.forEach(m => {
        const isAvailableNow = m.isAvailable && !m.isExpended;
        const stateLabel = m.isExpended
          ? 'Expended'
          : isAvailableNow
            ? 'Available'
            : m.isReadied
              ? 'Withheld'
              : 'Not Readied';
        const stateClass = m.isExpended
          ? 'maneuver-expended'
          : isAvailableNow
            ? 'maneuver-available'
            : m.isReadied
              ? 'maneuver-withheld'
              : 'maneuver-unreadied';
        const escapedHtmlName = m.name.replace(/"/g, '&quot;');
        const escapedJsName = m.name.replace(/\\/g, '\\\\').replace(/'/g, '\\\'');
        const clickAttr = isAvailableNow ? ` onclick="event.stopPropagation(); showManeuverPopup(this, '${escapedJsName}', '${m.type}')"` : '';
        const readyBtnLabel = m.isReadied ? 'Unready' : 'Ready';
        const readyBtnClass = m.isReadied ? 'maneuver-ready-btn is-readied' : 'maneuver-ready-btn';
        panelsHtml += `
          <div class="maneuver-card ${stateClass}" data-maneuver="${escapedHtmlName}" data-maneuver-type="${m.type}" data-readied="${m.isReadied}" data-available="${isAvailableNow}" data-expended="${m.isExpended}" title="${escapedHtmlName} (${m.type} - ${stateLabel})"${clickAttr}>
            <div class="maneuver-card-header">
              <span class="maneuver-name">${m.name}</span>
              <span class="maneuver-type-badge">${m.type}</span>
            </div>
            <div class="maneuver-card-footer">
              <span class="maneuver-state-badge">${stateLabel}</span>
              <button type="button" class="${readyBtnClass}" onclick="event.stopPropagation(); toggleReadyManeuver('${escapedJsName}')">${readyBtnLabel}</button>
            </div>
          </div>
        `;
      });

      panelsHtml += `
          </div>
        </div>
      `;
      return;
    }

    const sectionActions = categorized[section.category] || [];

    const catResource = (characterRep as any).actionCategoryResources?.[section.category];
    const resourceTag = catResource ? ` (${catResource.remaining}/${catResource.max})` : '';
    tabsHtml += `<span class="action-tab${isActive ? ' active' : ''}" data-action-tab="${section.category}" onclick="selectActionCategoryTab('${section.category}')">${section.title}${resourceTag}</span>`;

    const hasUses = !catResource || catResource.remaining > 0;
    panelsHtml += `
      <div class="action-tab-panel${isActive ? ' active' : ''}" data-action-category="${section.category}">
        <div class="spell-slot-grid">
    `;

    sectionActions.forEach(actionName => {
      const metadata = (characterRep as any).actionsMetadata && (characterRep as any).actionsMetadata[actionName];
      const statusName = (metadata && metadata.statusName) || actionName;
      const isActionActive = characterRep.statuses && characterRep.statuses.some((s: any) =>
        s.name === statusName || s.name.startsWith(statusName + ' +') || s.name.startsWith(statusName + ' -')
      );
      const isExhaustedDaily = metadata && typeof metadata.usesRemaining === 'number' && metadata.usesRemaining <= 0;
      const lacksEligibleSlot = metadata && Array.isArray(metadata.eligibleSacrificeSlots) && metadata.eligibleSacrificeSlots.length === 0;
      const slotClass = 'filled';
      const usedClass = (isActionActive || isExhaustedDaily) ? 'used' : '';
      const isSlotValid = hasUses && !lacksEligibleSlot;
      const invalidClass = isSlotValid ? '' : ' invalid';

      const modInfo = metadata && metadata.modifier;
      const modText = modInfo
        ? (modInfo.label || `${modInfo.value >= 0 ? '+' : ''}${modInfo.value}`)
        : '';
      const modHtml = modInfo
        ? ` <span class="action-slot-mod" data-action-mod="${actionName}">${modText}</span>`
        : '';
      const isPinned = isQuickActionPinned({ kind: 'action', name: actionName });
      const escapedJsAction = actionName.replace(/\\/g, '\\\\').replace(/'/g, '\\\'');
      const pinTitle = isPinned ? 'Remove from Quick Actions' : 'Pin to Dashboard Quick Actions';
      const pinBtnHtml = `<button type="button" class="quick-pin-btn${isPinned ? ' pinned' : ''}" title="${pinTitle}" aria-label="${pinTitle}" onclick="event.stopPropagation(); toggleQuickActionPin('action', '${escapedJsAction}')">${isPinned ? '★' : '☆'}</button>`;

      panelsHtml += `<div class="spell-slot has-quick-pin ${slotClass} ${usedClass}${invalidClass}" data-level="actions" data-slot="${globalSlotIndex++}" data-spell="${actionName}" data-used="${isActionActive}" data-valid="${isSlotValid}" data-class="Actions" data-preparation="Actions" data-category="${section.category}" title="${actionName}">${pinBtnHtml}${actionName}${modHtml}</div>`;
    });

    panelsHtml += `
        </div>
      </div>
    `;
  });

  tabsHtml += '</div>';

  actionsDiv.innerHTML = `
    <div class="spellcasting-class-header" style="display: flex; justify-content: flex-start; align-items: center; gap: 10px; border-bottom: 2px solid var(--border-color); padding-bottom: 8px; margin-bottom: 15px;">
        <h3 style="margin: 0; border: none; padding: 0; font-size: 1.3em; color: var(--primary-color);">Actions</h3>
        <button class="collapse-button" id="actionsCollapseBtn" onclick="toggleCollapse('actions')" title="Collapse/Expand">${isActionsCollapsed ? '▼' : '▲'}</button>
    </div>
    <div class="spell-slots-container">
      ${tabsHtml}
      ${panelsHtml}
    </div>
  `;

  container.appendChild(actionsDiv);

  actionsDiv.querySelectorAll('.action-slot-mod').forEach((modEl: Element) => {
    const actionName = (modEl as HTMLElement).dataset.actionMod;
    const modInfo = actionName && (characterRep as any).actionsMetadata?.[actionName]?.modifier;
    if (modInfo && modInfo.string) {
      addTooltip(modEl, modInfo.string);
    }
  });
}

/**
 * Client-side handler to trigger using a general action.
 */
export function useAction() {
  const slotData = getCurrentSlotData();
  if (!slotData || !slotData.spellName) {
    console.error('No action selected');
    return;
  }

  const metadata = (characterRep as any).actionsMetadata?.[slotData.spellName];
  const actionCost: ActionCostType = metadata?.actionType || 'standard';
  const isMovement = ['Charge', 'Run', 'Withdraw'].includes(slotData.spellName);

  if (!checkActionCostWithPrompt(characterRep.docId, actionCost, { isMovement })) {
    return;
  }

  const sacrificeSelect = document.querySelector('#sacrificeSlotSelect') as HTMLSelectElement | null;
  const targetCheckboxes = document.querySelectorAll('#spellTargetContainer input[name="spellTarget"]:checked');
  const targets = (sacrificeSelect && sacrificeSelect.value)
    ? [sacrificeSelect.value]
    : (targetCheckboxes.length > 0
      ? Array.from(targetCheckboxes).map((cb: any) => cb.value)
      : undefined);

  console.log('Using action:', slotData.spellName, targets);

  google.script.run
    .withSuccessHandler((rep: any) => {
      consumeActionCost(characterRep.docId, slotData.spellName, actionCost, { isMovement });
      onCharacterRepresentation(rep);
    })
    .withFailureHandler(function (error) {
      console.error('Error using action:', error);
      alert('Error using action: ' + error.message);
    })
    .OnUseAction(characterRep.docId, slotData.spellName, targets);

  hideSpellPopup();
}

let isManeuverActionPending = false;

/**
 * Shows a confirmation popup before expending an available Tome of Battle maneuver (matching spells/actions).
 */
export function showManeuverPopup(targetElement: HTMLElement, maneuverName: string, maneuverType = 'Maneuver') {
  if (!characterRep || !maneuverName || isManeuverActionPending) return;

  hideSpellPopup();
  hideMovePopup();
  hideNumberActionPopup();
  hideManeuverPopup();

  const lowerType = (maneuverType || '').toLowerCase();
  const actionLabel = lowerType === 'boost'
    ? 'Swift'
    : lowerType === 'counter'
      ? 'Immediate'
      : 'Standard';
  const escapedJsName = maneuverName.replace(/\\/g, '\\\\').replace(/'/g, '\\\'');
  const escapedJsType = (maneuverType || 'Maneuver').replace(/\\/g, '\\\\').replace(/'/g, '\\\'');

  const overlay = document.createElement('div');
  overlay.id = 'maneuverPopupOverlay';
  overlay.className = 'spell-popup-overlay show';
  document.body.appendChild(overlay);

  const popup = document.createElement('div');
  popup.id = 'maneuverPopup';
  popup.className = 'spell-popup show';

  popup.innerHTML = `
    <h3>${maneuverName}</h3>
    <div class="spell-info">
      <strong>Type:</strong> ${maneuverType || 'Maneuver'}
      <br><strong>Action:</strong> ${actionLabel}
    </div>
    <div class="spell-actions">
      <button type="button" class="spell-button cancel" onclick="hideManeuverPopup()">Cancel</button>
      <button type="button" class="spell-button cast" onclick="useManeuver('${escapedJsName}', '${escapedJsType}')">Use</button>
    </div>
  `;

  document.body.appendChild(popup);
  positionPopup(popup, targetElement);
  overlay.addEventListener('click', hideManeuverPopup);
}

/**
 * Hides the maneuver confirmation popup.
 */
export function hideManeuverPopup() {
  const overlay = document.getElementById('maneuverPopupOverlay');
  const popup = document.getElementById('maneuverPopup');
  if (overlay) overlay.remove();
  if (popup) popup.remove();
}

/**
 * Expends a readied Tome of Battle maneuver from the Maneuvers tab.
 */
export function useManeuver(maneuverName: string, maneuverType?: string) {
  if (!characterRep || !maneuverName || isManeuverActionPending) return;

  const lowerType = (maneuverType || '').toLowerCase();
  const actionCost: ActionCostType = lowerType === 'boost'
    ? 'swift'
    : lowerType === 'counter'
      ? 'immediate'
      : 'standard';

  if (!checkActionCostWithPrompt(characterRep.docId, actionCost)) {
    return;
  }

  hideManeuverPopup();
  isManeuverActionPending = true;
  google.script.run
    .withSuccessHandler((rep: any) => {
      isManeuverActionPending = false;
      consumeActionCost(characterRep.docId, maneuverName, actionCost);
      onCharacterRepresentation(rep);
    })
    .withFailureHandler(function (error) {
      isManeuverActionPending = false;
      console.error('Error using maneuver:', error);
      alert('Error using maneuver: ' + error.message);
    })
    .OnUseManeuver(characterRep.docId, maneuverName);
}

/**
 * Toggles a maneuver's Readied ([R]) state before combat.
 */
export function toggleReadyManeuver(maneuverName: string) {
  if (!characterRep || !maneuverName || isManeuverActionPending) return;

  isManeuverActionPending = true;
  google.script.run
    .withSuccessHandler((rep: any) => {
      isManeuverActionPending = false;
      onCharacterRepresentation(rep);
    })
    .withFailureHandler(function (error) {
      isManeuverActionPending = false;
      console.error('Error toggling readied maneuver:', error);
      alert('Error toggling readied maneuver: ' + error.message);
    })
    .OnToggleReadyManeuver(characterRep.docId, maneuverName);
}

/**
 * Recovers all expended Tome of Battle maneuvers for the encounter.
 */
export function recoverManeuvers() {
  if (!characterRep || isManeuverActionPending) return;

  isManeuverActionPending = true;
  google.script.run
    .withSuccessHandler((rep: any) => {
      isManeuverActionPending = false;
      onCharacterRepresentation(rep);
    })
    .withFailureHandler(function (error) {
      isManeuverActionPending = false;
      console.error('Error recovering maneuvers:', error);
      alert('Error recovering maneuvers: ' + error.message);
    })
    .OnRecoverManeuvers(characterRep.docId);
}

/**
 * Shows the dedicated Move action modal popup near the clicked element.
 */
export function showMovePopup(targetElement: HTMLElement) {
  // Hide any existing spell popup
  hideSpellPopup();
  // Hide any existing move popup
  hideMovePopup();

  // Create overlay
  const overlay = document.createElement('div');
  overlay.className = 'spell-popup-overlay show';
  overlay.id = 'movePopupOverlay';
  document.body.appendChild(overlay);

  // Create popup
  const popup = document.createElement('div');
  popup.className = 'spell-popup show';
  popup.id = 'movePopup';

  const maxSpeed = characterRep && characterRep.speed ? characterRep.speed.currentScore : 30;

  popup.innerHTML = `
        <h3>Use Move Action</h3>
        <div class="spell-info" style="margin-bottom: 15px;">
            <strong>Action:</strong> Move
            <br><strong>Max Speed:</strong> ${maxSpeed} ft.
            <div style="margin-top: 10px;">
              <label for="moveFeetInput" style="font-weight: bold; display: block; margin-bottom: 5px;">Distance (feet):</label>
              <input type="number" id="moveFeetInput" min="5" step="5" value="${maxSpeed}" max="${maxSpeed}" style="width: 80px; padding: 6px; border: 1px solid var(--border-color); border-radius: 4px; background: var(--background-secondary); color: var(--text-color);">
            </div>
        </div>
        
        <div class="spell-actions">
            <button class="spell-button cancel" onclick="window.hideMovePopup()">Cancel</button>
            <button class="spell-button cast" onclick="window.moveAction()">Move</button>
        </div>
    `;

  document.body.appendChild(popup);
  positionPopup(popup, targetElement);

  // Close when clicking overlay
  overlay.addEventListener('click', hideMovePopup);
}

/**
 * Hides the dedicated Move action modal popup.
 */
export function hideMovePopup() {
  const overlay = document.getElementById('movePopupOverlay');
  const popup = document.getElementById('movePopup');
  if (overlay) overlay.remove();
  if (popup) popup.remove();
}

/**
 * Client-side handler to trigger the move action.
 */
export function moveAction() {
  const input = document.getElementById('moveFeetInput') as HTMLInputElement;
  if (!input) return;
  const feet = parseInt(input.value || '0', 10);
  const maxSpeed = characterRep && characterRep.speed ? characterRep.speed.currentScore : 30;
  if (isNaN(feet) || feet <= 0 || feet > maxSpeed) {
    alert(`Please enter a valid distance between 5 and ${maxSpeed} feet.`);
    return;
  }

  if (!checkActionCostWithPrompt(characterRep.docId, 'move', { isMovement: true })) {
    return;
  }

  console.log('Executing Move Action:', feet);

  google.script.run
    .withSuccessHandler((rep: any) => {
      consumeActionCost(characterRep.docId, `Move ${feet} ft`, 'move', { isMovement: true });
      onCharacterRepresentation(rep);
    })
    .withFailureHandler(function (error) {
      console.error('Error executing move:', error);
      alert('Error: ' + error.message);
    })
    .OnMoveAction(characterRep.docId, feet);

  hideMovePopup();
}

/**
 * Shows the generic number action modal popup.
 */
export function showNumberActionPopup(targetElement: HTMLElement, actionName: string, metadata: any) {
  hideSpellPopup();
  hideMovePopup();
  hideNumberActionPopup();

  const overlay = document.createElement('div');
  overlay.id = 'numberActionPopupOverlay';
  overlay.className = 'spell-popup-overlay show';
  document.body.appendChild(overlay);

  const popup = document.createElement('div');
  popup.id = 'numberActionPopup';
  popup.className = 'spell-popup show';

  popup.innerHTML = `
        <h3>${actionName}</h3>
        <div class="spell-info">
            <strong>Max:</strong> ${metadata.maxNumber}
        </div>
        <div style="margin: 15px 0;">
            <label for="numberActionInput" style="display: block; margin-bottom: 5px; font-weight: bold;">${metadata.label}</label>
            <input type="number" id="numberActionInput" value="${metadata.maxNumber}" min="${metadata.minNumber}" max="${metadata.maxNumber}" style="width: 100%; padding: 8px; border: 1px solid var(--border-color); border-radius: 4px; background: var(--bg-card); color: var(--text-color); box-sizing: border-box;" />
        </div>
        <div class="spell-actions">
            <button class="spell-button cancel" onclick="window.hideNumberActionPopup()">Cancel</button>
            <button class="spell-button cast" onclick="window.useNumberAction('${actionName}')">Use</button>
        </div>
    `;

  document.body.appendChild(popup);
  positionPopup(popup, targetElement);

  overlay.addEventListener('click', hideNumberActionPopup);
}

/**
 * Hides the generic number action modal popup.
 */
export function hideNumberActionPopup() {
  const overlay = document.getElementById('numberActionPopupOverlay');
  const popup = document.getElementById('numberActionPopup');
  if (overlay) overlay.remove();
  if (popup) popup.remove();
}

/**
 * Client-side handler to trigger the generic number action.
 */
export function useNumberAction(actionName: string) {
  const input = document.getElementById('numberActionInput') as HTMLInputElement;
  if (!input) return;

  const value = parseInt(input.value || '0', 10);
  const metadata = characterRep.actionsMetadata && characterRep.actionsMetadata[actionName];
  if (!metadata) return;

  if (isNaN(value) || value < metadata.minNumber || value > metadata.maxNumber) {
    alert(`Please enter a valid value between ${metadata.minNumber} and ${metadata.maxNumber}.`);
    return;
  }

  const actionCost: ActionCostType = metadata.actionType || 'free';
  if (!checkActionCostWithPrompt(characterRep.docId, actionCost)) {
    return;
  }

  console.log(`Executing Number Action ${actionName}:`, value);

  google.script.run
    .withSuccessHandler((rep: any) => {
      consumeActionCost(characterRep.docId, actionName, actionCost);
      onCharacterRepresentation(rep);
    })
    .withFailureHandler(function (error) {
      console.error(`Error executing number action ${actionName}:`, error);
      alert('Error: ' + error.message);
    })
    .OnUseNumberAction(characterRep.docId, actionName, value);

  hideNumberActionPopup();
}

