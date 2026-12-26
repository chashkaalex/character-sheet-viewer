import { characterRep, setCharacterRep } from './state';
import { populateWeaponDropdown, populateSpecialAttackDropdown, RemoveStatus, updateAttacksOfOpportunityDisplay } from './dashboard_script';
import { PrepareSpellsUI } from './spells_script';
import { renderQuickActionsUI } from './dashboard/quick_actions';
import { startPartyStatusListener } from './party_sync_listener';
import { APP_VERSION as CLIENT_APP_VERSION } from '../../server/character/version';
import { renderRoundActionsUI } from './round_actions';
import { addTooltip, UpdateValueAndTooltip } from './character/tooltip_rolz';
import { populateInventory } from './character/inventory';
import { renderSkillsSection } from './character/skills_ui';
import { renderAdvancementSection, submitAdvancementXp } from './character/advancement_ui';
import { updateHpMeter } from './dashboard/hp';

export * from './character/tooltip_rolz';
export * from './character/inventory';
export * from './character/level_up_ui';
export { renderAdvancementSection, submitAdvancementXp };


export function checkAppVersion(serverVersion?: string) {
  const badge = document.getElementById('appVersionBadge');
  if (badge) {
    badge.textContent = `v${CLIENT_APP_VERSION}`;
  }

  if (!serverVersion || serverVersion === CLIENT_APP_VERSION) {
    return;
  }

  const banner = document.getElementById('outdatedVersionBanner');
  const bannerText = document.getElementById('outdatedVersionText');
  if (bannerText) {
    bannerText.textContent = `⚠️ Outdated app version loaded (yours: v${CLIENT_APP_VERSION}, latest: v${serverVersion}). Please reload the page.`;
  }
  if (banner) {
    banner.style.display = 'flex';
  }
  if (badge) {
    badge.classList.add('outdated');
    badge.title = `Outdated! Loaded: v${CLIENT_APP_VERSION} | Latest on server: v${serverVersion}`;
  }
}


export const SYNC_FLUSH_DEBOUNCE_MS = 2500;

let pendingFlushTimer: ReturnType<typeof setTimeout> | null = null;
let pendingFlushDocId: string | null = null;

function invokeBackgroundFlushRpc(docId: string): void {
  const gas = typeof window !== 'undefined' ? (window as any).google : (typeof google !== 'undefined' ? google : undefined);
  const runner = gas?.script?.run;
  if (!runner) return;

  const chained = typeof runner.withFailureHandler === 'function'
    ? runner.withFailureHandler((err: any) => {
        console.warn('[PersistenceSync] Background flush failed:', err);
      })
    : runner;

  if (typeof chained.FlushPendingSync === 'function') {
    chained.FlushPendingSync(docId);
  }
}

export function cancelPendingBackgroundSyncFlush(): void {
  if (pendingFlushTimer !== null) {
    clearTimeout(pendingFlushTimer);
    pendingFlushTimer = null;
  }
  pendingFlushDocId = null;
}

export function triggerImmediateBackgroundSyncFlush(): void {
  if (pendingFlushTimer === null || !pendingFlushDocId) {
    return;
  }
  const docId = pendingFlushDocId;
  cancelPendingBackgroundSyncFlush();
  invokeBackgroundFlushRpc(docId);
}

export function scheduleBackgroundSyncFlush(docId: string, delayMs = SYNC_FLUSH_DEBOUNCE_MS): void {
  if (!docId) return;
  if (pendingFlushTimer !== null) {
    clearTimeout(pendingFlushTimer);
  }
  pendingFlushDocId = docId;
  pendingFlushTimer = setTimeout(() => {
    pendingFlushTimer = null;
    pendingFlushDocId = null;
    invokeBackgroundFlushRpc(docId);
  }, delayMs);
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      triggerImmediateBackgroundSyncFlush();
      return;
    }
    if (document.visibilityState === 'visible' && typeof (window as any).google !== 'undefined' && (window as any).google.script?.run) {
      (window as any).google.script.run
        .withSuccessHandler((serverVer: string) => checkAppVersion(serverVer))
        .GetAppVersion();
    }
  });
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('pagehide', () => {
    triggerImmediateBackgroundSyncFlush();
  });
}

export function onCharacterRepresentation(response) {
  checkAppVersion(response?.appVersion);

  if (response.error) {
    let errorMessage = response.errorMessage;
    if (response.parseErrors && response.parseErrors.length > 0) {
      errorMessage += '\n\nDetails:\n' + response.parseErrors.join('\n');
    }
    alert(errorMessage);
    return;
  }

  if (!response.parseSuccess) {
    alert('Parse errors:\n' + response.parseErrors.join('\n'));
    return;
  }

  if (response.parseWarnings.length > 0) {
    alert('Parse warnings:\n' + response.parseWarnings.join('\n'));
  }

  setCharacterRep(response);

  if (response.hasPendingSync && response.docId) {
    scheduleBackgroundSyncFlush(response.docId);
  }

  if (response.mutationMessage) {
    alert(response.mutationMessage);
  }

  // Populate quick statuses datalist for adding new statuses
  const datalist = document.getElementById('quickStatusesList') as HTMLDataListElement;
  if (datalist) {
    datalist.innerHTML = '';
    if (characterRep.quickStatuses && characterRep.quickStatuses.length > 0) {
      characterRep.quickStatuses.forEach(status => {
        const option = document.createElement('option');
        option.value = status;
        datalist.appendChild(option);
      });
    }
  }

  // Always render statuses from server (this will clear existing ones and show only server statuses)
  renderServerStatuses(characterRep.statuses || []);

  //parsing and rendering
  // Format: Name (Race Class Level/...) — wraps meta cleanly onto its own row when space is tight
  const docUrl = `https://docs.google.com/document/d/${characterRep.docId}/edit`;
  const metaParts: string[] = [];
  if (characterRep.race) {
    metaParts.push(characterRep.race);
  }
  if (characterRep.classes && characterRep.classes.length > 0) {
    metaParts.push(characterRep.classes.map(c => `${c.name} ${c.level}`).join('/'));
  }

  let nameDisplay = `<span class="character-name-primary"><a href="${docUrl}" target="_blank" rel="noopener noreferrer">${characterRep.name}</a></span>`;
  if (metaParts.length > 0) {
    nameDisplay += `<span class="character-name-meta">(${metaParts.join(' ')})</span>`;
  }

  document.getElementById('characterName').innerHTML = nameDisplay;

  //render hp
  document.getElementById('hpCurrent').innerHTML = String(characterRep.hp.current);
  document.getElementById('hpMax').innerHTML = String(characterRep.hp.max);
  const hpMeter = document.getElementById('hpMeter') as HTMLMeterElement;
  updateHpMeter(
    hpMeter,
    characterRep.hp.current,
    characterRep.hp.max,
    characterRep.nonlethalDamage ?? 0,
    characterRep.temporaryHp ?? 0
  );

  const hpTempBadge = document.getElementById('hpTempBadge');
  if (hpTempBadge) {
    const tempHp = characterRep.temporaryHp ?? 0;
    if (tempHp > 0) {
      hpTempBadge.textContent = `+${tempHp} temp`;
      hpTempBadge.style.display = 'inline-block';
    } else {
      hpTempBadge.textContent = '';
      hpTempBadge.style.display = 'none';
    }
  }

  const hpNonlethalBadge = document.getElementById('hpNonlethalBadge');
  if (hpNonlethalBadge) {
    const nonlethal = characterRep.nonlethalDamage ?? 0;
    if (nonlethal > 0) {
      hpNonlethalBadge.textContent = `(${nonlethal} nonlethal)`;
      hpNonlethalBadge.style.display = 'inline-block';
    } else {
      hpNonlethalBadge.textContent = '';
      hpNonlethalBadge.style.display = 'none';
    }
  }


  //render saves
  if (characterRep.saves) {
    UpdateValueAndTooltip('fortBonus', characterRep.saves.Fort);
    UpdateValueAndTooltip('refBonus', characterRep.saves.Ref);
    UpdateValueAndTooltip('willBonus', characterRep.saves.Will);
  }
  //render initiative and AC
  UpdateValueAndTooltip('initBonus', characterRep.initBonus);
  const initBonusSignEl = document.getElementById('initBonusSign');
  if (initBonusSignEl && characterRep.initBonus !== undefined && characterRep.initBonus !== null) {
    const bonusVal = Number(characterRep.initBonus.bonus ?? characterRep.initBonus.currentScore ?? 0);
    initBonusSignEl.textContent = bonusVal >= 0 ? '+' : '';
  }
  renderRoundActionsUI(characterRep.docId);

  //render speed
  document.getElementById('speedValue').innerHTML = characterRep.speed?.currentScore || '-';
  if (characterRep.speed) {
    addTooltip('speedValue', characterRep.speed.string);
  }

  //render encumbrance / load
  const loadEl = document.getElementById('loadValue');
  if (loadEl && characterRep.encumbrance) {
    const enc = characterRep.encumbrance;
    const prefix = enc.loadCategory === 'Overloaded' ? '⚠️ ' : '';
    const loadColor = enc.loadCategory === 'Overloaded'
      ? ' style="color: #dc3545; font-weight: bold;"'
      : '';
    loadEl.innerHTML = `<span${loadColor}>${prefix}${enc.loadCategory} (${enc.totalWeight}/${enc.heavyLoadMax} lb)</span>`;
    const penaltyParts: string[] = [];
    if (enc.maxDexCap !== null) penaltyParts.push(`Max Dex +${enc.maxDexCap}`);
    if (enc.acpPenalty < 0) penaltyParts.push(`ACP ${enc.acpPenalty}`);
    if (enc.reducesSpeed) penaltyParts.push('Speed reduced');
    const penaltyInfo = penaltyParts.length > 0 ? ` | Penalties: ${penaltyParts.join(', ')}` : ' | No load penalties';
    addTooltip(
      'loadValue',
      `${enc.totalWeight} lb carried (Light ≤ ${enc.lightLoadMax} lb | Medium ≤ ${enc.mediumLoadMax} lb | Heavy ≤ ${enc.heavyLoadMax} lb)${penaltyInfo}`
    );
  }

  UpdateValueAndTooltip('acValue', characterRep.ac);
  if (characterRep.ac && characterRep.ac.touch) {
    UpdateValueAndTooltip('touchAcValue', characterRep.ac.touch);
  }
  if (characterRep.ac && characterRep.ac.flatFooted) {
    UpdateValueAndTooltip('flatFootedAcValue', characterRep.ac.flatFooted);
  }

  // Populate weapon dropdown and display weapon stats
  populateWeaponDropdown();

  // Populate special attack dropdown and display special attack stats
  populateSpecialAttackDropdown();

  // Update attacks of opportunity
  updateAttacksOfOpportunityDisplay();

  const formatSigned = (value: number): string => (value >= 0 ? `+${value}` : `${value}`);

  // Populate abilities stat cards
  const abilitiesGrid = document.getElementById('abilitiesGrid');
  if (abilitiesGrid) {
    abilitiesGrid.innerHTML = '';

    if (characterRep.abilities) {
      const abilityOrder = ['Str', 'Dex', 'Con', 'Int', 'Wis', 'Cha'];
      abilityOrder.forEach(abilityName => {
        const ability = characterRep.abilities[abilityName];
        if (!ability) return;

        const isBuffed = ability.currentScore > ability.score;
        const isPenalized = ability.currentScore < ability.score;
        const scoreStateClass = isBuffed ? ' buffed' : isPenalized ? ' penalized' : '';
        const baseScoreHtml = ability.currentScore !== ability.score
          ? `<span class="ability-base-score">(base ${ability.score})</span>`
          : '';

        const card = document.createElement('div');
        card.className = 'ability-card';
        card.innerHTML = `
          <div class="ability-card-name">${abilityName.toUpperCase()}</div>
          <div class="ability-card-mod" data-ability="${abilityName}" data-field="modifier">${formatSigned(ability.modifier)}</div>
          <div class="ability-card-scores">
            <span class="ability-card-current${scoreStateClass}" data-ability="${abilityName}" data-field="currentScore">${ability.currentScore}</span>
            ${baseScoreHtml}
          </div>
        `;
        abilitiesGrid.appendChild(card);

        const currentScoreElement = card.querySelector('.ability-card-current');
        addTooltip(currentScoreElement, ability.string, ability.rolzRollMessage);

        const modifierElement = card.querySelector('.ability-card-mod');
        addTooltip(modifierElement, ability.string, ability.rolzRollMessage);
      });
    }
  }

  // Populate skills grid
  renderSkillsSection(characterRep);

  // Populate optional Advancement section tab
  renderAdvancementSection(characterRep.advancement ?? null);

  //populate spells
  PrepareSpellsUI();
  renderQuickActionsUI();

  //populate inventory
  populateInventory();

  //populate party UI
  const partyBtn = document.getElementById('partyButton');
  if (characterRep && characterRep.partyName) {
    partyBtn.style.display = 'inline-block';
  } else {
    partyBtn.style.display = 'none';
  }

  if (characterRep.dbLink) {
    console.log(`Firebase Realtime Database link: ${characterRep.dbLink}`);
    startPartyStatusListener(characterRep);
  } else {
    console.log('Firebase Realtime Database link (DB_LINK) not configured.');
  }

  // Trigger top bar ready animation
  const header = document.querySelector('.header');
  if (header) {
    header.classList.remove('ui-ready');
    void (header as HTMLElement).offsetWidth; // force reflow to restart animation
    header.classList.add('ui-ready');
  }
}
export function renderServerStatuses(statuses) {
  const statusesList = document.getElementById('statusesList');
  const emptyStatus = document.getElementById('emptyStatus');

  // Enable/disable the clear all button based on status presence
  const clearAllBtn = document.getElementById('clearAllStatusesButton') as HTMLButtonElement;
  if (clearAllBtn) {
    clearAllBtn.disabled = (!statuses || statuses.length === 0);
  }

  // Clear any existing statuses (except the empty template)
  const existingStatuses = statusesList.querySelectorAll('.status-item:not(#emptyStatus)');
  existingStatuses.forEach(status => status.remove());

  // Render each status from the server
  statuses.forEach(status => {
    const statusDiv = document.createElement('div');
    statusDiv.className = 'status-item';

    // Create the status display using the shared function
    const statusData = {
      name: status.name,
      duration: status.duration,
      elapsed: status.elapsed,
      description: status.description
    };

    createStatusDisplay(statusDiv, statusData);

    // Insert before the empty status template
    statusesList.insertBefore(statusDiv, emptyStatus);
  });
}

/**
 * Converts rounds to a readable time format
 * @param {number} rounds - The number of rounds
 * @returns {string} - Formatted time string
 */
export function formatRoundsToReadable(rounds) {
  if (rounds < 0) {
    return 'endless';
  }
  if (rounds >= 600) {
    const hours = Math.floor(rounds / 600);
    const remainingRounds = rounds % 600;
    if (remainingRounds === 0) {
      return `${hours} hour${hours !== 1 ? 's' : ''}`;
    }
    const minutes = Math.floor(remainingRounds / 10);
    const finalRounds = remainingRounds % 10;
    const parts = [`${hours} hour${hours !== 1 ? 's' : ''}`];
    if (minutes > 0) parts.push(`${minutes} min${minutes !== 1 ? 's' : ''}`);
    if (finalRounds > 0) parts.push(`${finalRounds} round${finalRounds !== 1 ? 's' : ''}`);
    return parts.join(', ');
  } else if (rounds >= 10) {
    const minutes = Math.floor(rounds / 10);
    const remainingRounds = rounds % 10;
    if (remainingRounds === 0) {
      return `${minutes} minute${minutes !== 1 ? 's' : ''}`;
    }
    return `${minutes} min${minutes !== 1 ? 's' : ''}, ${remainingRounds} round${remainingRounds !== 1 ? 's' : ''}`;
  } else {
    return `${rounds} round${rounds !== 1 ? 's' : ''}`;
  }
}

export function createStatusDisplay(containerElement, statusData) {
  // Clear the container and create the new structure
  containerElement.innerHTML = '';

  // Create the status name display
  const nameSpan = document.createElement('span');
  nameSpan.className = 'status-name-display';
  nameSpan.textContent = statusData.name;
  containerElement.appendChild(nameSpan);

  if (statusData.description) {
    addTooltip(nameSpan, statusData.description);
  }

  // Create the duration display with readable format
  const durationSpan = document.createElement('span');
  durationSpan.className = 'status-duration-display';
  durationSpan.textContent = `Duration: ${formatRoundsToReadable(statusData.duration)}`;
  containerElement.appendChild(durationSpan);

  // Create the elapsed display with readable format
  const elapsedSpan = document.createElement('span');
  elapsedSpan.className = 'status-elapsed-display';
  elapsedSpan.textContent = `Elapsed: ${formatRoundsToReadable(statusData.elapsed)}`;
  containerElement.appendChild(elapsedSpan);

  // Add the remove button
  const removeBtn = document.createElement('button');
  removeBtn.className = 'status-remove-btn';
  removeBtn.textContent = '✖';
  removeBtn.onclick = function () { RemoveStatus(this, statusData.name); };
  containerElement.appendChild(removeBtn);
}

