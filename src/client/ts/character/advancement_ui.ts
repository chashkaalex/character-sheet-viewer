import type {
  AdvancementLogEntry,
  CharacterAdvancementState
} from '../../../server/character/properties/advancement';
import { characterRep } from '../state';
import { showSection } from '../section_navigation_script';
import { onCharacterRepresentation } from '../character_script';

function escapeHtml(text: string): string {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatNumber(n: number): string {
  return Math.trunc(n).toLocaleString('en-US');
}

function renderLogEntryHtml(entry: AdvancementLogEntry): string {
  if (entry.kind === 'xp') {
    const isPositive = entry.amount >= 0;
    const signed = isPositive ? `+${formatNumber(entry.amount)}` : formatNumber(entry.amount);
    const signClass = isPositive ? 'advancement-amount-pos' : 'advancement-amount-neg';
    const commentHtml = entry.comment
      ? `<span class="advancement-log-comment">${escapeHtml(entry.comment)}</span>`
      : '';
    return `
      <li class="advancement-log-item advancement-log-xp">
        <span class="advancement-log-date">${escapeHtml(entry.date)}</span>
        <span class="advancement-log-amount ${signClass}">${signed} XP</span>
        ${commentHtml}
      </li>
    `;
  }

  if (entry.kind === 'levelUp') {
    return `
      <li class="advancement-log-item advancement-log-levelup">
        <span class="advancement-level-badge">Level ${entry.level}</span>
        <span class="advancement-log-summary">${escapeHtml(entry.summary)}</span>
      </li>
    `;
  }

  return `
    <li class="advancement-log-item advancement-log-note">
      <span class="advancement-log-note-text">${escapeHtml(entry.text)}</span>
    </li>
  `;
}

/**
 * Renders the dedicated Advancement section tab and its contents.
 * When `advancement` is null (sheet has no `Advancement:` section), hides the tab completely.
 */
export function renderAdvancementSection(advancement: CharacterAdvancementState | null | undefined): void {
  const tabEl = document.getElementById('advancementTab');
  const sectionEl = document.getElementById('section5');
  const container = document.getElementById('advancementContainer');

  if (!advancement) {
    if (tabEl) {
      tabEl.style.display = 'none';
      tabEl.textContent = 'Advancement';
    }
    if (container) {
      container.innerHTML = '';
    }
    if (sectionEl && sectionEl.classList.contains('active')) {
      showSection(0);
    }
    return;
  }

  if (tabEl) {
    tabEl.style.display = '';
    tabEl.innerHTML = advancement.canLevelUp
      ? 'Advancement <span class="advancement-tab-badge" title="Level Up Available!">⬆</span>'
      : 'Advancement';
  }

  if (!container) return;

  const span = Math.max(1, advancement.nextLevelXp - advancement.currentLevelFloor);
  const progressRaw = ((advancement.xp - advancement.currentLevelFloor) / span) * 100;
  const progressPct = Math.max(0, Math.min(100, progressRaw));
  const nextLevelNum = advancement.effectiveCharacterLevel + 1;

  const eclLabel = advancement.levelAdjustment > 0
    ? `ECL ${advancement.effectiveCharacterLevel} (LA +${advancement.levelAdjustment})`
    : `Level ${advancement.effectiveCharacterLevel}`;

  const remainingText = advancement.canLevelUp
    ? `Eligible for Level ${advancement.attainableLevel}!`
    : `${formatNumber(advancement.xpToNextLevel)} XP to Level ${nextLevelNum}`;

  const levelUpBannerHtml = advancement.canLevelUp
    ? `
      <div class="advancement-levelup-banner" id="advancementLevelUpBanner">
        <span>⬆ <strong>Level Up Available!</strong> You have reached the threshold for Level ${advancement.attainableLevel} (${formatNumber(advancement.nextLevelXp)} XP).</span>
        <button type="button" id="advancementLevelUpBtn" class="hpbutton" onclick="openLevelUpDialog(false)">⬆ Level Up</button>
      </div>
    `
    : '';

  const reversedEntries = [...(advancement.entries || [])].reverse();
  const entriesHtml = reversedEntries.length > 0
    ? `<ul class="advancement-log-list">${reversedEntries.map(renderLogEntryHtml).join('')}</ul>`
    : '<p class="advancement-log-empty">No advancement entries recorded yet.</p>';

  container.innerHTML = `
    <div class="stat-group advancement-card">
      <div class="stat-group-header">
        <h3>Experience &amp; Advancement</h3>
        <span class="advancement-ecl-pill">${escapeHtml(eclLabel)}</span>
      </div>
      ${levelUpBannerHtml}
      <div class="advancement-xp-summary">
        <div class="advancement-xp-stat">
          <span class="advancement-xp-label">Current XP</span>
          <span class="advancement-xp-value" id="advancementCurrentXp">${formatNumber(advancement.xp)}</span>
        </div>
        <div class="advancement-xp-stat">
          <span class="advancement-xp-label">Next Level (Lv ${nextLevelNum})</span>
          <span class="advancement-xp-value" id="advancementNextLevelXp">${formatNumber(advancement.nextLevelXp)}</span>
        </div>
        <div class="advancement-xp-stat">
          <span class="advancement-xp-label">Progress</span>
          <span class="advancement-xp-remaining" id="advancementRemainingXp">${escapeHtml(remainingText)}</span>
        </div>
      </div>
      <div class="advancement-progress-track" title="${progressPct.toFixed(1)}% toward Level ${nextLevelNum}">
        <div class="advancement-progress-fill" style="width: ${progressPct.toFixed(1)}%;"></div>
      </div>
      <div class="advancement-form">
        <input type="number" id="advancementXpAmount" class="advancement-input advancement-amount-input" placeholder="XP amount (e.g. 500)" step="1" />
        <input type="text" id="advancementXpComment" class="advancement-input advancement-comment-input" placeholder="Comment (optional, e.g. The battle of Brindol)" />
        <div class="advancement-form-actions">
          <button type="button" id="advancementAddXpBtn" class="hpbutton" onclick="submitAdvancementXp('add')">Add XP</button>
          <button type="button" id="advancementSetXpBtn" class="passed-button" onclick="submitAdvancementXp('set')">Set Total</button>
          ${!advancement.canLevelUp ? '<button type="button" id="advancementMilestoneBtn" class="passed-button" onclick="openLevelUpDialog(true)" title="Level up via DM milestone without waiting for XP threshold">Milestone Level Up</button>' : ''}
        </div>
      </div>
    </div>

    <div class="stat-group advancement-card">
      <div class="stat-group-header">
        <h3>Advancement Story</h3>
        <span class="advancement-log-count">${reversedEntries.length} ${reversedEntries.length === 1 ? 'entry' : 'entries'}</span>
      </div>
      ${entriesHtml}
    </div>
  `;
}

/**
 * Submits an XP update (Add XP or Set Total) to the server and refreshes the UI.
 */
export function submitAdvancementXp(mode: 'add' | 'set' = 'add'): void {
  if (!characterRep?.docId) return;

  const amountInput = document.getElementById('advancementXpAmount') as HTMLInputElement | null;
  const commentInput = document.getElementById('advancementXpComment') as HTMLInputElement | null;
  const addBtn = document.getElementById('advancementAddXpBtn') as HTMLButtonElement | null;
  const setBtn = document.getElementById('advancementSetXpBtn') as HTMLButtonElement | null;

  const rawAmount = amountInput ? amountInput.value.trim() : '';
  const parsedAmount = parseInt(rawAmount, 10);
  if (!rawAmount || isNaN(parsedAmount)) {
    alert('Please enter a valid XP number.');
    return;
  }
  if (mode === 'set' && parsedAmount < 0) {
    alert('Total XP cannot be negative.');
    return;
  }

  const comment = commentInput ? commentInput.value.trim() : '';

  if (addBtn) addBtn.disabled = true;
  if (setBtn) setBtn.disabled = true;

  const reenable = () => {
    if (addBtn) addBtn.disabled = false;
    if (setBtn) setBtn.disabled = false;
  };

  (google.script.run
    .withSuccessHandler((updatedRep: any) => {
      reenable();
      onCharacterRepresentation(updatedRep);
    })
    .withFailureHandler((error: any) => {
      reenable();
      console.error('Error updating XP:', error);
      alert('Error updating XP: ' + (error?.message || error));
    }) as any)
    .UpdateXp(characterRep.docId, parsedAmount, mode, comment);
}
