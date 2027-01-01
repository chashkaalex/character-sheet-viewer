import { characterRep } from '../state';
import { addTooltip } from '../character_script';
import {
  buildBatchedRolzMessage,
  evaluateAttackConfirmation,
  extractNaturalD20,
  extractRollLabel,
  parseCritMinFromCritString
} from '../character/rolz_confirm';
import { checkActionCostWithPrompt, consumeActionCost, getRoundState } from '../round_actions';
import { updateAttacksOfOpportunityDisplay } from './combat';

let showFullAttack = false;
let showSneakAttack = false;
let showTwf: boolean | null = null;
let lastTwfDocId: string | null = null;
let selectedWeaponName: string | null = null;
let selectedWeaponDocId: string | null = null;
let selectedOffHandName: string | null = null;
let offHandUserCleared = false;

export function selectDefaultWeaponIndex(
  weapons: Array<{ name?: string; isPreferred?: boolean }>,
  isMonk = false
): number {
  if (!weapons || weapons.length === 0) return -1;
  const preferredIdx = weapons.findIndex(w => Boolean(w && w.isPreferred));
  if (preferredIdx !== -1) {
    return preferredIdx;
  }
  if (isMonk) {
    const unarmedIdx = weapons.findIndex(w => w?.name === 'Unarmed');
    if (unarmedIdx !== -1) return unarmedIdx;
  }
  if (weapons[0]?.name === 'Unarmed' && weapons.length > 1) {
    return 1;
  }
  return 0;
}

/**
 * Populates the weapon dropdown with available weapons.
 */
export function populateWeaponDropdown() {
  const weaponSelect = document.getElementById('weaponSelect');
  const weapons = characterRep.weapons || [];

  weaponSelect.innerHTML = '';

  if (weapons.length === 0) {
    weaponSelect.innerHTML = '<option value="">No weapons available</option>';
    return;
  }

  const defaultOption = document.createElement('option');
  defaultOption.value = '';
  defaultOption.textContent = 'Select a weapon...';
  weaponSelect.appendChild(defaultOption);

  weapons.forEach((weapon, index) => {
    if (weapon && weapon.name) {
      const option = document.createElement('option');
      option.value = String(index);
      option.textContent = weapon.name;
      weaponSelect.appendChild(option);
    }
  });

  if (characterRep?.docId !== selectedWeaponDocId) {
    selectedWeaponDocId = characterRep?.docId || null;
    selectedWeaponName = null;
    selectedOffHandName = null;
    offHandUserCleared = false;
  }

  let targetIdx = -1;
  if (selectedWeaponName) {
    targetIdx = weapons.findIndex(w => w && w.name === selectedWeaponName);
  }
  if (targetIdx === -1) {
    targetIdx = selectDefaultWeaponIndex(weapons, Boolean(characterRep?.isMonk));
  }

  if (targetIdx !== -1) {
    (weaponSelect as HTMLSelectElement).value = String(targetIdx);
    onWeaponChange();
  }
}

function populateOffHandDropdown() {
  const offHandSelect = document.getElementById('offHandSelect') as HTMLSelectElement;
  const mainSelect = document.getElementById('weaponSelect') as HTMLSelectElement;
  if (!offHandSelect || !characterRep.twf) return;

  const mainIndex = parseInt(mainSelect.value, 10);
  offHandSelect.innerHTML = '';

  const noneOption = document.createElement('option');
  noneOption.value = '';
  noneOption.textContent = 'None';
  offHandSelect.appendChild(noneOption);

  const validCombos = characterRep.twf.combinations.filter(c => c.mainWeaponIndex === mainIndex);
  const validOffIndices = new Set(validCombos.map(c => c.offWeaponIndex));

  const weapons = characterRep.weapons || [];
  weapons.forEach((weapon, index) => {
    if (validOffIndices.has(index) && weapon && weapon.name) {
      const option = document.createElement('option');
      option.value = String(index);
      option.textContent = weapon.name;
      offHandSelect.appendChild(option);
    }
  });

  // Restore previously selected off-hand weapon if still valid, then sheet-marked [**] preferred off-hand,
  // or auto-select best off-hand when character has TWF feat
  let targetOffIdx = -1;
  if (selectedOffHandName) {
    targetOffIdx = weapons.findIndex((w, i) => validOffIndices.has(i) && w && w.name === selectedOffHandName);
  }
  if (targetOffIdx === -1 && !offHandUserCleared) {
    targetOffIdx = weapons.findIndex((w, i) => validOffIndices.has(i) && Boolean(w && w.isPreferredOffHand));
  }
  if (targetOffIdx === -1 && !offHandUserCleared && isTwfEnabled() && characterRep.twf.hasTWF && validCombos.length > 0) {
    const bestCombo = validCombos.reduce((best, cur) =>
      cur.offAttackBonus > best.offAttackBonus ? cur : best
    );
    targetOffIdx = bestCombo.offWeaponIndex;
  }

  if (targetOffIdx !== -1) {
    offHandSelect.value = String(targetOffIdx);
    selectedOffHandName = weapons[targetOffIdx]?.name || null;
  } else {
    offHandSelect.value = '';
  }
}

export function onFullAttackToggle(checkbox: HTMLInputElement) {
  showFullAttack = checkbox.checked;
  updateWeaponStatsDisplay();
}

export function onSneakAttackToggle(checkbox: HTMLInputElement) {
  showSneakAttack = checkbox.checked;
  updateWeaponStatsDisplay();
}

function hasTwfCombinations(): boolean {
  return Boolean(characterRep && characterRep.twf && characterRep.twf.combinations && characterRep.twf.combinations.length > 0);
}

function isTwfEnabled(): boolean {
  if (!hasTwfCombinations()) return false;
  if (characterRep?.docId !== lastTwfDocId) {
    lastTwfDocId = characterRep?.docId || null;
    showTwf = Boolean(characterRep?.twf?.hasTWF);
  } else if (showTwf === null) {
    showTwf = Boolean(characterRep?.twf?.hasTWF);
  }
  return showTwf;
}

export function onTwfToggle(checkbox: HTMLInputElement) {
  showTwf = checkbox.checked;
  const offHandSelect = document.getElementById('offHandSelect') as HTMLSelectElement | null;
  if (!showTwf) {
    if (offHandSelect) {
      offHandSelect.value = '';
    }
  } else {
    offHandUserCleared = false;
    populateOffHandDropdown();
  }
  updateWeaponStatsDisplay();
}

function renderWeaponTogglesHtml(): string {
  const hasSneak = Boolean(characterRep && characterRep.sneakAttack && characterRep.sneakAttack.dice > 0);
  const sneakTitle = hasSneak ? ` title="Sneak Attack: ${characterRep.sneakAttack.string}"` : '';
  return `
    <div class="weapon-toggles-group">
      <label class="full-attack-toggle">
        <input type="checkbox" id="fullAttackToggle" onchange="onFullAttackToggle(this)" ${showFullAttack ? 'checked' : ''}>
        show full
      </label>
      ${showFullAttack ? '<button type="button" class="roll-all-attacks-btn" onclick="rollAllFullAttacks()" title="Roll all remaining attacks in this Full Attack sequence">🎲 Roll All</button>' : ''}
      ${hasSneak ? `
        <label class="full-attack-toggle"${sneakTitle}>
          <input type="checkbox" id="sneakAttackToggle" onchange="onSneakAttackToggle(this)" ${showSneakAttack ? 'checked' : ''}>
          sneak attack
        </label>
      ` : ''}
    </div>
  `;
}

function renderWeaponStats(
  statsElement: HTMLElement,
  atkValue: string, dmgValue: string, critValue: string,
  atkTooltip: string, dmgTooltip: string,
  idPrefix: string,
  atkRolzRollMessage?: string,
  dmgRolzRollMessage?: string,
  warningText?: string | null
) {
  statsElement.innerHTML = `
    <div class="weapon-stat-item">
      <label class="weapon-field-label">ATTACK</label>
      <span id="${idPrefix}AtkValue" class="ability-card-mod weapon-stat-pill">${atkValue}</span>
    </div>
    <div class="weapon-stat-item">
      <label class="weapon-field-label">DAMAGE</label>
      <div class="weapon-stat-value-row">
        <span id="${idPrefix}DmgValue" class="ability-card-mod weapon-stat-pill weapon-stat-pill-text">${dmgValue}</span>
        ${warningText ? `<span id="${idPrefix}WarningBadge" class="weapon-warning-badge" style="cursor:help; margin-left:4px;" title="${warningText}">⚠️</span>` : ''}
      </div>
    </div>
    <div class="weapon-stat-item">
      <label class="weapon-field-label">CRIT</label>
      <span id="${idPrefix}CritValue" class="ability-card-mod weapon-stat-pill">${critValue}</span>
    </div>
    ${idPrefix === 'weapon' ? renderWeaponTogglesHtml() : ''}
  `;

  const atkEl = document.getElementById(`${idPrefix}AtkValue`);
  if (atkEl) {
    atkEl.dataset.attackMode = 'standard';
    atkEl.dataset.attackLabel = 'Weapon Attack';
    atkEl.dataset.isAttackRoll = 'true';
    atkEl.dataset.critMin = String(parseCritMinFromCritString(critValue));
  }
  addTooltip(atkEl, atkTooltip, atkRolzRollMessage);
  addTooltip(document.getElementById(`${idPrefix}DmgValue`), dmgTooltip, dmgRolzRollMessage);
  if (warningText) {
    addTooltip(document.getElementById(`${idPrefix}WarningBadge`), warningText);
  }
}

function renderFullAttackStats(
  statsElement: HTMLElement,
  attacks: Array<{ atkValue: string; tooltip?: string; atkString?: string; rolzAtkRollMessage?: string }>,
  weaponName: string,
  dmgValue: string,
  critValue: string,
  dmgTooltip: string,
  dmgRolz: string | undefined,
  warningText: string | null | undefined,
  options: {
    atkIdPrefix: string;
    dmgId: string;
    critId: string;
    warningId: string;
    labelPrefix: string;
    handPriority: number;
    includeToggles: boolean;
  }
) {
  const attacksHtml = attacks.map((atk, i) =>
    `<span id="${options.atkIdPrefix}${i}" class="multi-atk-span" title="Click to roll">${atk.atkValue}</span>`
  ).join(' / ');

  statsElement.innerHTML = `
    <div class="weapon-stat-item">
      <label class="weapon-field-label">ATTACK</label>
      <span class="ability-card-mod weapon-stat-pill weapon-stat-pill-text multi-atk-group">${attacksHtml}</span>
    </div>
    <div class="weapon-stat-item">
      <label class="weapon-field-label">DAMAGE</label>
      <div class="weapon-stat-value-row">
        <span id="${options.dmgId}" class="ability-card-mod weapon-stat-pill weapon-stat-pill-text">${dmgValue}</span>
        ${warningText ? `<span id="${options.warningId}" class="weapon-warning-badge" style="cursor:help; margin-left:4px;" title="${warningText}">⚠️</span>` : ''}
      </div>
    </div>
    <div class="weapon-stat-item">
      <label class="weapon-field-label">CRIT</label>
      <span id="${options.critId}" class="ability-card-mod weapon-stat-pill">${critValue}</span>
    </div>
    ${options.includeToggles ? renderWeaponTogglesHtml() : ''}
  `;

  const critMin = String(parseCritMinFromCritString(critValue));
  attacks.forEach((atk, i) => {
    const el = document.getElementById(`${options.atkIdPrefix}${i}`);
    if (el) {
      el.dataset.attackMode = 'full-round';
      el.dataset.attackLabel = `${weaponName} (${options.labelPrefix}#${i + 1})`;
      el.dataset.isAttackRoll = 'true';
      el.dataset.critMin = critMin;
      el.dataset.attackBonus = String(parseInt(atk.atkValue, 10) || 0);
      el.dataset.handPriority = String(options.handPriority);
      el.dataset.attackOrder = String(i);
      if (characterRep?.docId && getRoundState(characterRep.docId).rolledAttackIds.includes(el.id)) {
        el.classList.add('attack-rolled');
      }
    }
    addTooltip(el, atk.tooltip || atk.atkString, atk.rolzAtkRollMessage);
  });
  addTooltip(document.getElementById(options.dmgId), dmgTooltip, dmgRolz);
  if (warningText) {
    addTooltip(document.getElementById(options.warningId), warningText);
  }
}

export function sortFullAttackElements(elements: HTMLElement[]): HTMLElement[] {
  return [...elements].sort((a, b) => {
    const bonusDiff = (parseInt(b.dataset.attackBonus || '0', 10) || 0) - (parseInt(a.dataset.attackBonus || '0', 10) || 0);
    if (bonusDiff !== 0) return bonusDiff;
    const handDiff = (parseInt(a.dataset.handPriority || '0', 10) || 0) - (parseInt(b.dataset.handPriority || '0', 10) || 0);
    if (handDiff !== 0) return handDiff;
    return (parseInt(a.dataset.attackOrder || '0', 10) || 0) - (parseInt(b.dataset.attackOrder || '0', 10) || 0);
  });
}

function updateWeaponStatsDisplay() {
  const mainSelect = document.getElementById('weaponSelect') as HTMLSelectElement;
  const offHandSelect = document.getElementById('offHandSelect') as HTMLSelectElement;
  const offHandRow = document.getElementById('offHandRow');
  const mainStats = document.getElementById('weaponCombinedStats');
  const offHandStats = document.getElementById('offHandStats');

  if (!mainSelect || !mainStats) return;

  const mainIdx = parseInt(mainSelect.value, 10);
  const offHandIdx = offHandSelect ? parseInt(offHandSelect.value, 10) : NaN;

  if (isNaN(mainIdx) || !characterRep.weapons || !characterRep.weapons[mainIdx]) {
    mainStats.innerHTML = '-';
    if (offHandRow) offHandRow.style.display = 'none';
    const twfToggleRow = document.getElementById('twfToggleRow');
    if (twfToggleRow) {
      twfToggleRow.style.display = 'none';
      twfToggleRow.innerHTML = '';
    }
    return;
  }

  const mainWeapon = characterRep.weapons[mainIdx];
  const blockingShieldName = characterRep.blockingShieldName;
  if (mainWeapon.requiresTwoHands && blockingShieldName) {
    if (offHandRow) offHandRow.style.display = 'none';
    const twfToggleRow = document.getElementById('twfToggleRow');
    if (twfToggleRow) {
      twfToggleRow.style.display = 'none';
      twfToggleRow.innerHTML = '';
    }
    if (offHandStats) offHandStats.innerHTML = '-';

    mainStats.innerHTML = '';
    const msgDiv = document.createElement('div');
    msgDiv.className = 'weapon-stat-item weapon-shield-blocked';
    msgDiv.textContent = `Cannot use ${mainWeapon.name} when ${blockingShieldName} is used.`;
    mainStats.appendChild(msgDiv);
    return;
  }

  const twfEnabled = isTwfEnabled();
  const isTwfActive = twfEnabled && !isNaN(offHandIdx) && characterRep.weapons && characterRep.weapons[offHandIdx];

  const mainDmgValue = (showSneakAttack && mainWeapon.sneakDmgValue) ? mainWeapon.sneakDmgValue : mainWeapon.dmgValue;
  const mainDmgTooltip = (showSneakAttack && mainWeapon.sneakDamageString) ? mainWeapon.sneakDamageString : mainWeapon.damageBonus.string;
  const mainDmgRolz = (showSneakAttack && mainWeapon.sneakRolzDmgRollMessage) ? mainWeapon.sneakRolzDmgRollMessage : mainWeapon.rolzDmgRollMessage;

  const twfToggleRow = document.getElementById('twfToggleRow');
  if (twfToggleRow) {
    if (hasTwfCombinations()) {
      const twfTitle = characterRep?.twf?.hasTWF
        ? 'Two-Weapon Fighting feat'
        : 'Two-Weapon Fighting without feat (-4/-8 light off-hand, -6/-10 one-handed off-hand)';
      twfToggleRow.style.display = '';
      twfToggleRow.innerHTML = `
        <label class="full-attack-toggle" title="${twfTitle}">
          <input type="checkbox" id="twfToggle" onchange="onTwfToggle(this)" ${twfEnabled ? 'checked' : ''}>
          use second
        </label>
      `;
    } else {
      twfToggleRow.style.display = 'none';
      twfToggleRow.innerHTML = '';
    }
  }

  // 1. Show/hide off-hand row based on TWF setting (keep visible in both single and full attack modes)
  if (offHandRow) {
    if (twfEnabled) {
      const hasValidOffHand = Array.from(offHandSelect?.options || []).some(opt => opt.value !== '');
      offHandRow.style.display = hasValidOffHand ? 'contents' : 'none';
    } else {
      offHandRow.style.display = 'none';
    }
  }

  // 2. Render stats based on showFullAttack and isTwfActive
  if (showFullAttack) {
    if (isTwfActive) {
      const offWeapon = characterRep.weapons[offHandIdx];
      const combo = characterRep.twf?.combinations?.find(
        c => c.mainWeaponIndex === mainIdx && c.offWeaponIndex === offHandIdx
      );
      const offDmgValue = (showSneakAttack && (combo?.sneakOffDmgValue || offWeapon.sneakDmgValue))
        ? (combo?.sneakOffDmgValue || offWeapon.sneakDmgValue)
        : (combo?.offDmgValue || offWeapon.dmgValue);
      const offDmgTooltip = (showSneakAttack && (combo?.sneakOffDamageString || offWeapon.sneakDamageString))
        ? (combo?.sneakOffDamageString || offWeapon.sneakDamageString)
        : (combo?.offDamageString || offWeapon.damageBonus.string);
      const offDmgRolz = (showSneakAttack && (combo?.sneakRolzDmgRollMessage || offWeapon.sneakRolzDmgRollMessage))
        ? (combo?.sneakRolzDmgRollMessage || offWeapon.sneakRolzDmgRollMessage)
        : (combo?.rolzDmgRollMessage || offWeapon.rolzDmgRollMessage);

      const mainFullAttacks = mainWeapon.fullAttack?.twfMain?.[offHandIdx]?.attacks;
      const offFullAttacks = offWeapon.fullAttack?.twfOff?.[mainIdx]?.attacks;

      if (mainFullAttacks && mainFullAttacks.length > 0 && offFullAttacks && offFullAttacks.length > 0) {
        interface UnifiedTwfAttack {
          id: string;
          hand: 'MH' | 'OH';
          handPriority: number;
          orderInHand: number;
          bonusNum: number;
          atkValue: string;
          tooltip?: string;
          atkString?: string;
          rolzAtkRollMessage?: string;
          weaponName: string;
          critMin: string;
        }

        const mainCritMin = String(parseCritMinFromCritString(mainWeapon.critValue));
        const offCritMin = String(parseCritMinFromCritString(offWeapon.critValue));

        const unifiedAttacks: UnifiedTwfAttack[] = [
          ...mainFullAttacks.map((atk: any, i: number) => ({
            id: `twfMainAtk${i}`,
            hand: 'MH' as const,
            handPriority: 0,
            orderInHand: i,
            bonusNum: parseInt(atk.atkValue, 10) || 0,
            atkValue: atk.atkValue,
            tooltip: atk.tooltip,
            atkString: atk.atkString,
            rolzAtkRollMessage: atk.rolzAtkRollMessage,
            weaponName: mainWeapon.name,
            critMin: mainCritMin
          })),
          ...offFullAttacks.map((atk: any, i: number) => ({
            id: `twfOffAtk${i}`,
            hand: 'OH' as const,
            handPriority: 1,
            orderInHand: i,
            bonusNum: parseInt(atk.atkValue, 10) || 0,
            atkValue: atk.atkValue,
            tooltip: atk.tooltip,
            atkString: atk.atkString,
            rolzAtkRollMessage: atk.rolzAtkRollMessage,
            weaponName: offWeapon.name,
            critMin: offCritMin
          }))
        ].sort((a, b) => {
          if (b.bonusNum !== a.bonusNum) return b.bonusNum - a.bonusNum;
          if (a.handPriority !== b.handPriority) return a.handPriority - b.handPriority;
          return a.orderInHand - b.orderInHand;
        });

        const unifiedAttacksHtml = unifiedAttacks.map(atk => {
          const handCls = atk.hand === 'MH' ? 'twf-hand-mh' : 'twf-hand-oh';
          const handTitle = atk.hand === 'MH' ? `Main Hand: ${atk.weaponName}` : `Off-Hand: ${atk.weaponName}`;
          return `<span id="${atk.id}" class="multi-atk-span" title="Click to roll (${handTitle})">${atk.atkValue}<span class="twf-hand-tag ${handCls}">${atk.hand}</span></span>`;
        }).join('<span class="twf-atk-sep">/</span>');

        mainStats.innerHTML = `
          <div class="weapon-stat-item">
            <label class="weapon-field-label">FULL ATTACK (MH / OH)</label>
            <span class="ability-card-mod weapon-stat-pill weapon-stat-pill-text multi-atk-group twf-unified-atk-group">${unifiedAttacksHtml}</span>
          </div>
        `;

        if (offHandStats) {
          offHandStats.innerHTML = `
            <div class="weapon-stat-item">
              <label class="weapon-field-label">MAIN DMG</label>
              <div class="weapon-stat-value-row">
                <span id="twfFullMainDmg" class="ability-card-mod weapon-stat-pill weapon-stat-pill-text">${mainDmgValue}</span>
                <span class="twf-compact-crit" title="Main Hand Crit">${mainWeapon.critValue}</span>
                ${mainWeapon.additionalDamageWarning ? `<span id="twfMainWarningBadge" class="weapon-warning-badge" style="cursor:help;" title="${mainWeapon.additionalDamageWarning}">⚠️</span>` : ''}
              </div>
            </div>
            <div class="weapon-stat-item">
              <label class="weapon-field-label">OFF DMG</label>
              <div class="weapon-stat-value-row">
                <span id="twfFullOffDmg" class="ability-card-mod weapon-stat-pill weapon-stat-pill-text">${offDmgValue}</span>
                <span class="twf-compact-crit" title="Off-Hand Crit">${offWeapon.critValue}</span>
                ${offWeapon.additionalDamageWarning ? `<span id="twfOffWarningBadge" class="weapon-warning-badge" style="cursor:help;" title="${offWeapon.additionalDamageWarning}">⚠️</span>` : ''}
              </div>
            </div>
            ${renderWeaponTogglesHtml()}
          `;
        }

        unifiedAttacks.forEach(atk => {
          const el = document.getElementById(atk.id);
          if (el) {
            el.dataset.attackMode = 'full-round';
            el.dataset.attackLabel = `${atk.weaponName} (${atk.hand} #${atk.orderInHand + 1})`;
            el.dataset.isAttackRoll = 'true';
            el.dataset.critMin = atk.critMin;
            el.dataset.attackBonus = String(atk.bonusNum);
            el.dataset.handPriority = String(atk.handPriority);
            el.dataset.attackOrder = String(atk.orderInHand);
            if (characterRep?.docId && getRoundState(characterRep.docId).rolledAttackIds.includes(el.id)) {
              el.classList.add('attack-rolled');
            }
          }
          addTooltip(el, atk.tooltip || atk.atkString, atk.rolzAtkRollMessage);
        });
        addTooltip(document.getElementById('twfFullMainDmg'), mainDmgTooltip, mainDmgRolz);
        addTooltip(document.getElementById('twfFullOffDmg'), offDmgTooltip, offDmgRolz);
        if (mainWeapon.additionalDamageWarning) {
          addTooltip(document.getElementById('twfMainWarningBadge'), mainWeapon.additionalDamageWarning);
        }
        if (offWeapon.additionalDamageWarning) {
          addTooltip(document.getElementById('twfOffWarningBadge'), offWeapon.additionalDamageWarning);
        }
        return;
      }
    }

    const normalAttacks = mainWeapon.fullAttack?.normal?.attacks;
    if (normalAttacks && normalAttacks.length > 0) {
      renderFullAttackStats(
        mainStats,
        normalAttacks,
        mainWeapon.name,
        mainDmgValue,
        mainWeapon.critValue,
        mainDmgTooltip,
        mainDmgRolz,
        mainWeapon.additionalDamageWarning,
        {
          atkIdPrefix: 'weaponFullAtk',
          dmgId: 'weaponDmgValue',
          critId: 'weaponCritValue',
          warningId: 'weaponWarningBadge',
          labelPrefix: '',
          handPriority: 0,
          includeToggles: true
        }
      );
      if (offHandStats) offHandStats.innerHTML = '-';
    } else {
      renderWeaponStats(
        mainStats,
        mainWeapon.atkValue, mainDmgValue, mainWeapon.critValue,
        mainWeapon.attackBonus.string, mainDmgTooltip,
        'weapon',
        mainWeapon.rolzAtkRollMessage,
        mainDmgRolz,
        mainWeapon.additionalDamageWarning
      );
      if (offHandStats) offHandStats.innerHTML = '-';
    }
  } else {
    if (isTwfActive) {
      const offWeapon = characterRep.weapons[offHandIdx];
      const combo = characterRep.twf.combinations.find(
        c => c.mainWeaponIndex === mainIdx && c.offWeaponIndex === offHandIdx
      );

      if (combo) {
        const offDmgValue = (showSneakAttack && (combo.sneakOffDmgValue || offWeapon.sneakDmgValue))
          ? (combo.sneakOffDmgValue || offWeapon.sneakDmgValue)
          : (combo.offDmgValue || offWeapon.dmgValue);
        const offDmgTooltip = (showSneakAttack && (combo.sneakOffDamageString || offWeapon.sneakDamageString))
          ? (combo.sneakOffDamageString || offWeapon.sneakDamageString)
          : (combo.offDamageString || offWeapon.damageBonus.string);
        const offDmgRolz = (showSneakAttack && (combo.sneakRolzDmgRollMessage || offWeapon.sneakRolzDmgRollMessage))
          ? (combo.sneakRolzDmgRollMessage || offWeapon.sneakRolzDmgRollMessage)
          : (combo.rolzDmgRollMessage || offWeapon.rolzDmgRollMessage);

        const mainAtkStr = (combo.mainAttackBonus >= 0 ? '+' : '') + combo.mainAttackBonus;
        const offAtkStr = (combo.offAttackBonus >= 0 ? '+' : '') + combo.offAttackBonus;

        renderWeaponStats(
          mainStats,
          mainAtkStr, mainDmgValue, mainWeapon.critValue,
          combo.mainAttackString, mainDmgTooltip,
          'weapon',
          `#d20${combo.mainAttackBonus >= 0 ? '+' : ''}${combo.mainAttackBonus} #${mainWeapon.name} Attack (MH)`,
          mainDmgRolz,
          mainWeapon.additionalDamageWarning
        );

        if (offHandStats) {
          renderWeaponStats(
            offHandStats,
            offAtkStr, offDmgValue, offWeapon.critValue,
            combo.offAttackString, offDmgTooltip,
            'offHand',
            `#d20${combo.offAttackBonus >= 0 ? '+' : ''}${combo.offAttackBonus} #${offWeapon.name} Attack (OH)`,
            offDmgRolz,
            offWeapon.additionalDamageWarning
          );
        }
      }
    } else {
      renderWeaponStats(
        mainStats,
        mainWeapon.atkValue, mainDmgValue, mainWeapon.critValue,
        mainWeapon.attackBonus.string, mainDmgTooltip,
        'weapon',
        mainWeapon.rolzAtkRollMessage,
        mainDmgRolz,
        mainWeapon.additionalDamageWarning
      );
      if (offHandStats) offHandStats.innerHTML = '-';
    }
  }
}

/**
 * Handles weapon selection change and updates the displayed stats in a unified string.
 */
export function onWeaponChange() {
  const mainSelect = document.getElementById('weaponSelect') as HTMLSelectElement;
  if (!mainSelect) return;

  const idx = parseInt(mainSelect.value, 10);
  if (!isNaN(idx) && characterRep?.weapons?.[idx]?.name) {
    selectedWeaponName = characterRep.weapons[idx].name;
  }

  if (hasTwfCombinations()) {
    populateOffHandDropdown();
  }
  updateAttacksOfOpportunityDisplay();

  updateWeaponStatsDisplay();
}

export function onOffHandChange() {
  const offHandSelect = document.getElementById('offHandSelect') as HTMLSelectElement | null;
  if (offHandSelect) {
    const idx = parseInt(offHandSelect.value, 10);
    if (!isNaN(idx) && characterRep?.weapons?.[idx]?.name) {
      selectedOffHandName = characterRep.weapons[idx].name;
      offHandUserCleared = false;
    } else {
      selectedOffHandName = null;
      offHandUserCleared = true;
    }
  }
  updateWeaponStatsDisplay();
}

export function rollAllFullAttacks() {
  if (!characterRep?.docId) return;
  const roomId = (characterRep.rolzRoomId || '').trim();

  const allSpans = sortFullAttackElements(
    Array.from(document.querySelectorAll('.multi-atk-span')) as HTMLElement[]
  );
  const unrolled = allSpans.filter(el => el.dataset.rolzRollMessage && !el.classList.contains('attack-rolled'));
  const targets = unrolled.length > 0 ? unrolled : allSpans.filter(el => el.dataset.rolzRollMessage);

  if (targets.length === 0) {
    alert('No attack rolls available.');
    return;
  }

  const isFollowUp = getRoundState(characterRep.docId).fullAttackInProgress;
  if (!checkActionCostWithPrompt(characterRep.docId, 'full-round', { isFullAttackFollowUp: isFollowUp })) {
    return;
  }

  const rollAllBtn = document.querySelector('.roll-all-attacks-btn') as HTMLButtonElement | null;
  const origBtnText = rollAllBtn ? rollAllBtn.textContent : null;
  const setRollAllLoading = (text: string | null) => {
    if (!rollAllBtn) return;
    if (text !== null) {
      rollAllBtn.disabled = true;
      rollAllBtn.textContent = text;
    } else {
      rollAllBtn.disabled = false;
      rollAllBtn.textContent = origBtnText || '🎲 Roll All';
    }
  };

  const attackEntries = targets.map((el, idx) => {
    const rollMessage = el.dataset.rolzRollMessage!;
    const fallbackLabel = el.dataset.attackLabel || `Attack ${idx + 1}`;
    return {
      el,
      label: extractRollLabel(rollMessage, fallbackLabel),
      rollMessage,
      critMin: parseInt(el.dataset.critMin || '20', 10) || 20
    };
  });

  const batchedAttackMsg = buildBatchedRolzMessage(
    attackEntries.map(e => ({ label: e.label, rollMessage: e.rollMessage }))
  );

  setRollAllLoading('🎲 Rolling...');

  // Send ALL iterative attacks in 1 single Rolz POST to avoid Rolz.org rate limiting
  // @ts-ignore
  google.script.run
    .withSuccessHandler((responseStr: string) => {
      const attackLines: string[] = [];
      const confirmQueue: Array<{
        attackIndex: number;
        label: string;
        kind: 'crit' | 'fumble';
        badge: string;
        rollMessage: string;
      }> = [];

      let usedFallback = false;
      try {
        const res = JSON.parse(responseStr);
        usedFallback = Boolean(res.usedFallback);
        const items = res.message?.content?.items || [];

        attackEntries.forEach((entry, i) => {
          const item = items[i];
          if (item) {
            attackLines.push(`• ${entry.label}: ${item.result} ${item.details || ''}`.trim());
            const natD20 = extractNaturalD20(item);
            const confirmKind = evaluateAttackConfirmation(natD20, entry.critMin);
            if (confirmKind) {
              const prefix = confirmKind === 'crit' ? 'Crit Confirm' : 'Fumble Confirm';
              const badge = confirmKind === 'crit' ? '⚡ Crit Confirm' : '💀 Fumble Confirm';
              confirmQueue.push({
                attackIndex: i,
                label: `${prefix} - ${entry.label}`,
                kind: confirmKind,
                badge,
                rollMessage: entry.rollMessage
              });
            }
          } else {
            attackLines.push(`• ${entry.label}: (no result)`);
          }
        });
      } catch {
        attackLines.push('• Full Attack: (parse error)');
      }

      // Mark all attacks in this batch as consumed in round action economy
      attackEntries.forEach((entry) => {
        const followUp = getRoundState(characterRep.docId).fullAttackInProgress;
        consumeActionCost(characterRep.docId, entry.label, 'full-round', {
          isFullAttack: true,
          isFullAttackFollowUp: followUp,
          attackId: entry.el.id
        });
      });

      if (confirmQueue.length === 0) {
        setRollAllLoading(null);
        const fallbackNote = usedFallback ? '\n⚠️ Rolz unavailable — rolled locally' : '';
        alert(`🎲 Full Attack Results\n────────────────────────\n${attackLines.join('\n')}${fallbackNote}`);
        return;
      }

      // Batch ALL needed Crit/Fumble confirmations into 1 single follow-up Rolz POST
      setRollAllLoading('🎲 Confirming...');
      const batchedConfirmMsg = buildBatchedRolzMessage(
        confirmQueue.map(c => ({ label: c.label, rollMessage: c.rollMessage }))
      );

      // @ts-ignore
      google.script.run
        .withSuccessHandler((confirmRespStr: string) => {
          setRollAllLoading(null);
          const confirmByAttackIdx = new Map<number, string>();
          let confirmFallback = false;
          try {
            const cRes = JSON.parse(confirmRespStr);
            confirmFallback = Boolean(cRes.usedFallback);
            const cItems = cRes.message?.content?.items || [];
            confirmQueue.forEach((cEntry, cIdx) => {
              const cItem = cItems[cIdx];
              if (cItem) {
                confirmByAttackIdx.set(
                  cEntry.attackIndex,
                  `  ↳ ${cEntry.badge}: ${cItem.result} ${cItem.details || ''}`.trim()
                );
              } else {
                confirmByAttackIdx.set(cEntry.attackIndex, `  ↳ ${cEntry.badge}: (no result)`);
              }
            });
          } catch {
            confirmQueue.forEach((cEntry) => {
              confirmByAttackIdx.set(cEntry.attackIndex, `  ↳ ${cEntry.badge}: (parse error)`);
            });
          }

          const finalLines: string[] = [];
          attackLines.forEach((line, i) => {
            finalLines.push(line);
            const confirmLine = confirmByAttackIdx.get(i);
            if (confirmLine) finalLines.push(confirmLine);
          });
          const fallbackNote = (usedFallback || confirmFallback) ? '\n⚠️ Rolz unavailable — rolled locally' : '';
          alert(`🎲 Full Attack Results\n────────────────────────\n${finalLines.join('\n')}${fallbackNote}`);
        })
        .withFailureHandler((err: any) => {
          setRollAllLoading(null);
          alert(`🎲 Full Attack Results\n────────────────────────\n${attackLines.join('\n')}\n⚠️ Confirmation roll error: ${err.message}`);
        })
        .PostRollToRolz(roomId, batchedConfirmMsg, characterRep.name);
    })
    .withFailureHandler((err: any) => {
      setRollAllLoading(null);
      alert(`Error rolling Full Attack: ${err.message}`);
    })
    .PostRollToRolz(roomId, batchedAttackMsg, characterRep.name);
}

