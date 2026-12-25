import type {
  LevelUpChoices,
  LevelUpClassOption,
  LevelUpOptionsRep,
  LevelUpSpellChoice
} from '../../../server/character/level_up';
import type { AbilityName } from '../../../server/character/properties/abilities/ability_types';
import { characterRep } from '../state';
import { onCharacterRepresentation } from '../character_script';

interface LevelUpDialogState {
  options: LevelUpOptionsRep;
  skipXpCheck: boolean;
  selectedClassName: string;
  hpRoll: number;
  abilityIncrease: AbilityName | null;
  skillIncreases: Record<string, number>;
  addedSkills: string[];
  feats: string[];
  specialAbilitiesText: string;
  spellsKnownText: string;
  maneuversText: string;
  notes: string;
}

let dialogState: LevelUpDialogState | null = null;

function escapeHtml(text: string): string {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getMod(score: number): number {
  return Math.floor((score - 10) / 2);
}

function formatSigned(n: number): string {
  return n >= 0 ? `+${n}` : `${n}`;
}

function isSkillClassFor(skillName: string, classSkills: readonly string[]): boolean {
  const norm = skillName.trim().toLowerCase();
  const base = norm.replace(/\s*\([^)]*\)\s*$/, '').trim();
  for (const entry of classSkills) {
    const e = entry.trim().toLowerCase();
    if (e === norm || e === base || e === `${base} (all)` || e === `${base} (all skills, taken individually)`) {
      return true;
    }
  }
  return false;
}

function getSelectedClassOption(state: LevelUpDialogState): LevelUpClassOption {
  const all = [...state.options.currentClasses, ...state.options.allClasses];
  return (
    all.find(c => c.name.toLowerCase() === state.selectedClassName.toLowerCase()) ||
    state.options.currentClasses[0] ||
    state.options.allClasses[0]
  );
}

function computeBudgetAndSpent(state: LevelUpDialogState): {
  budget: number;
  spent: number;
  remaining: number;
  allCharacterClassSkills: string[];
  chosenClassSkills: string[];
} {
  const cls = getSelectedClassOption(state);
  const baseInt = state.options.baseAbilities.Int ?? 10;
  const effInt = state.abilityIncrease === 'Int' ? baseInt + 1 : baseInt;
  const intMod = getMod(effInt);
  const budget =
    Math.max(1, cls.skillPointsPerLevel + intMod) +
    (state.options.isHuman ? 1 : 0) +
    (state.options.hasNymphsKiss ? 1 : 0);

  const chosenClassSkills = cls.classSkills || [];
  const allCharacterClassSkills = [...chosenClassSkills];
  for (const c of state.options.currentClasses) {
    allCharacterClassSkills.push(...(c.classSkills || []));
  }

  let spent = 0;
  for (const [name, delta] of Object.entries(state.skillIncreases)) {
    if (!delta) continue;
    const cost = isSkillClassFor(name, chosenClassSkills) ? 1 : 2;
    spent += delta * cost;
  }

  return {
    budget,
    spent,
    remaining: Math.round((budget - spent) * 100) / 100,
    allCharacterClassSkills,
    chosenClassSkills
  };
}

function parseSpellsText(raw: string): LevelUpSpellChoice[] {
  return raw
    .split(',')
    .map(s => s.trim())
    .filter(Boolean)
    .map(token => {
      const m = token.match(/^(\d+)\s*:\s*(.+)$/);
      if (m) return { level: parseInt(m[1], 10), name: m[2].trim() };
      return { level: 1, name: token };
    });
}

function parseCommaList(raw: string): string[] {
  return raw
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
}

function buildPreviewLogLine(state: LevelUpDialogState): string {
  const cls = getSelectedClassOption(state);
  const baseCon = state.options.baseAbilities.Con ?? 10;
  const baseConMod = getMod(baseCon);
  const effCon = state.abilityIncrease === 'Con' ? baseCon + 1 : baseCon;
  const effConMod = getMod(effCon);
  const levelHpGain = Math.max(1, state.hpRoll + effConMod);
  const retroHp = Math.max(0, (effConMod - baseConMod) * state.options.currentLevel);
  const totalHpGain = levelHpGain + retroHp;
  const prevMax = state.options.currentHp.max;
  const newMax = prevMax + totalHpGain;

  const parts: string[] = [];
  parts.push(`${cls.name} ${cls.nextLevel}`);
  const retroNote = retroHp > 0 ? `, retro Con +${retroHp}` : '';
  parts.push(`HP +${totalHpGain} (roll ${state.hpRoll} + Con ${formatSigned(effConMod)}${retroNote}; ${prevMax}->${newMax})`);

  if (state.abilityIncrease) {
    const prev = state.options.baseAbilities[state.abilityIncrease] ?? 10;
    parts.push(`Ability: +1 ${state.abilityIncrease} (${prev}->${prev + 1})`);
  }

  const feats = state.feats.map(f => f.trim()).filter(Boolean);
  if (feats.length > 0) {
    parts.push(`${feats.length === 1 ? 'Feat' : 'Feats'}: ${feats.join(', ')}`);
  }

  const skillParts = Object.entries(state.skillIncreases)
    .filter(([, d]) => d > 0)
    .map(([name, d]) => `${name} +${d}`);
  if (skillParts.length > 0) {
    parts.push(`Skills: ${skillParts.join(', ')}`);
  }

  const spells = parseSpellsText(state.spellsKnownText);
  if (spells.length > 0) {
    parts.push(`Spells: ${spells.map(sp => `${sp.name} (Lv ${sp.level})`).join(', ')}`);
  }

  const maneuvers = parseCommaList(state.maneuversText);
  if (maneuvers.length > 0) {
    parts.push(`Maneuvers: ${maneuvers.join(', ')}`);
  }

  const features = parseCommaList(state.specialAbilitiesText);
  if (features.length > 0) {
    parts.push(`Features: ${features.join(', ')}`);
  }

  if (state.notes.trim()) {
    parts.push(`Notes: ${state.notes.trim()}`);
  }

  return `Level ${state.options.newLevel}: ${parts.join(' | ')}`;
}

function renderLevelUpModalBody(): void {
  const body = document.getElementById('levelUpModalBody');
  if (!body || !dialogState) return;

  const state = dialogState;
  const opts = state.options;
  const cls = getSelectedClassOption(state);
  const { budget, spent, remaining, allCharacterClassSkills, chosenClassSkills } = computeBudgetAndSpent(state);

  const baseCon = opts.baseAbilities.Con ?? 10;
  const baseConMod = getMod(baseCon);
  const effCon = state.abilityIncrease === 'Con' ? baseCon + 1 : baseCon;
  const effConMod = getMod(effCon);
  const levelHpGain = Math.max(1, state.hpRoll + effConMod);
  const retroHp = Math.max(0, (effConMod - baseConMod) * opts.currentLevel);
  const totalHpGain = levelHpGain + retroHp;

  const currentClassNames = new Set(opts.currentClasses.map(c => c.name.toLowerCase()));
  const newClassOptions = opts.allClasses.filter(c => !currentClassNames.has(c.name.toLowerCase()));

  const classOptionsHtml = `
    <optgroup label="Current Classes">
      ${opts.currentClasses
        .map(
          c =>
            `<option value="${escapeHtml(c.name)}" ${c.name.toLowerCase() === cls.name.toLowerCase() ? 'selected' : ''}>${escapeHtml(c.name)} ${c.currentLevel} → ${c.nextLevel} (${c.hd}, ${c.skillPointsPerLevel}+Int skills)</option>`
        )
        .join('')}
    </optgroup>
    <optgroup label="Multiclass / Prestige Class">
      ${newClassOptions
        .map(
          c =>
            `<option value="${escapeHtml(c.name)}" ${c.name.toLowerCase() === cls.name.toLowerCase() ? 'selected' : ''}>${escapeHtml(c.name)} 1 (${c.hd}, ${c.skillPointsPerLevel}+Int skills)</option>`
        )
        .join('')}
    </optgroup>
  `;

  const abilitiesList: AbilityName[] = ['Str', 'Dex', 'Con', 'Int', 'Wis', 'Cha'];
  const abilitySectionHtml = opts.gainsAbilityIncrease
    ? `
      <div class="levelup-section">
        <h4>2. Ability Score Increase (+1 at Level ${opts.newLevel})</h4>
        <div class="levelup-ability-grid">
          ${abilitiesList
            .map(ab => {
              const cur = opts.baseAbilities[ab] ?? 10;
              const next = cur + 1;
              const modBump = getMod(next) > getMod(cur) ? ` (mod ${formatSigned(getMod(cur))}→${formatSigned(getMod(next))})` : '';
              const active = state.abilityIncrease === ab ? 'active' : '';
              return `<button type="button" class="levelup-ability-btn ${active}" onclick="onLevelUpAbilitySelect('${ab}')">${ab}: ${cur}→${next}${modBump}</button>`;
            })
            .join('')}
        </div>
      </div>
    `
    : '';

  const skillMap = new Map<string, number>();
  for (const s of opts.existingSkills) {
    skillMap.set(s.name, s.ranks);
  }
  for (const added of state.addedSkills) {
    if (!skillMap.has(added)) skillMap.set(added, 0);
  }
  const displayedSkills = Array.from(skillMap.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  const availableNewSkills = opts.allSkillNames.filter(n => !skillMap.has(n));

  const skillRowsHtml = displayedSkills
    .map(([name, baseRanks]) => {
      const delta = state.skillIncreases[name] || 0;
      const isClass = isSkillClassFor(name, chosenClassSkills);
      const isClassAny = isSkillClassFor(name, allCharacterClassSkills);
      const step = isClass ? 1 : 0.5;
      const costPerStep = 1;
      const maxRanks = isClassAny ? opts.newLevel + 3 : (opts.newLevel + 3) / 2;
      const newRanks = baseRanks + delta;
      const canInc = remaining >= costPerStep && newRanks + step <= maxRanks + 1e-6;
      const canDec = delta > 0;
      const safeName = escapeHtml(name).replace(/'/g, '&#39;');

      return `
        <div class="levelup-skill-row">
          <span class="levelup-skill-name">
            ${escapeHtml(name)}
            <span class="levelup-skill-tag ${isClass ? 'class-skill' : 'cross-skill'}">${isClass ? 'Class' : 'Cross'}</span>
          </span>
          <span class="levelup-skill-ranks">${baseRanks}${delta > 0 ? ` <strong>→ ${newRanks}</strong>` : ''} / ${maxRanks}</span>
          <span class="levelup-skill-controls">
            <button type="button" class="levelup-step-btn" ${canDec ? '' : 'disabled'} onclick="onLevelUpSkillDelta('${safeName}', -${step})">−</button>
            <button type="button" class="levelup-step-btn" ${canInc ? '' : 'disabled'} onclick="onLevelUpSkillDelta('${safeName}', ${step})">+</button>
          </span>
        </div>
      `;
    })
    .join('');

  const gainsClassBonusFeat = cls.bonusFeatLevels.includes(cls.nextLevel);
  const expectedFeats = (opts.gainsStandardFeat ? 1 : 0) + (gainsClassBonusFeat ? 1 : 0);
  const featHint =
    expectedFeats > 0
      ? `You gain ${expectedFeats} feat${expectedFeats > 1 ? 's' : ''} this level (${[
          opts.gainsStandardFeat ? `Level ${opts.newLevel} standard feat` : '',
          gainsClassBonusFeat ? `${cls.name} ${cls.nextLevel} bonus feat` : ''
        ]
          .filter(Boolean)
          .join(' + ')}).`
      : 'No standard feat due this level (optional if granted by DM/campaign).';

  const featInputsHtml = state.feats
    .map(
      (f, idx) => `
      <div class="levelup-feat-row">
        <input type="text" class="advancement-input levelup-feat-input" list="levelUpFeatsDatalist" value="${escapeHtml(f)}" placeholder="Feat name..." oninput="onLevelUpFeatInput(${idx}, this.value)" />
        <button type="button" class="levelup-step-btn" onclick="onLevelUpRemoveFeat(${idx})" title="Remove feat">✕</button>
      </div>
    `
    )
    .join('');

  const previewLine = buildPreviewLogLine(state);

  body.innerHTML = `
    <h2>Level Up: ${escapeHtml(opts.characterName)} (Level ${opts.currentLevel} → ${opts.newLevel})</h2>

    <div class="levelup-section">
      <h4>1. Choose Class</h4>
      <select id="levelUpClassSelect" class="advancement-input levelup-full-input" onchange="onLevelUpClassChange(this.value)">
        ${classOptionsHtml}
      </select>
    </div>

    ${abilitySectionHtml}

    <div class="levelup-section">
      <h4>${opts.gainsAbilityIncrease ? '3' : '2'}. Hit Points (${cls.hd} + Con ${formatSigned(effConMod)})</h4>
      <div class="levelup-hp-row">
        <label for="levelUpHpRollInput">Die Roll (1–${cls.hitDieSides}):</label>
        <input type="number" id="levelUpHpRollInput" class="advancement-input levelup-hp-input" min="1" max="${cls.hitDieSides}" step="1" value="${state.hpRoll}" oninput="onLevelUpHpRollChange(this.value)" />
        <button type="button" id="levelUpRollHdBtn" class="passed-button" onclick="onLevelUpRollHitDie()">🎲 Roll ${cls.hd}</button>
        <span class="levelup-hp-preview" id="levelUpHpPreview">
          Gain: <strong>+${totalHpGain} HP</strong> (${opts.currentHp.max} → ${opts.currentHp.max + totalHpGain})${retroHp > 0 ? ` <em>incl. +${retroHp} retro Con</em>` : ''}
        </span>
      </div>
    </div>

    <div class="levelup-section">
      <div class="levelup-section-header">
        <h4>${opts.gainsAbilityIncrease ? '4' : '3'}. Skill Points</h4>
        <span class="advancement-ecl-pill">Remaining: ${remaining} / ${budget} (Spent: ${spent})</span>
      </div>
      <div class="levelup-skills-list">${skillRowsHtml}</div>
      <div class="levelup-add-skill-row">
        <select id="levelUpNewSkillSelect" class="advancement-input">
          <option value="">+ Train a new skill...</option>
          ${availableNewSkills.map(n => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join('')}
        </select>
        <button type="button" class="passed-button" onclick="onLevelUpAddSkill()">Add</button>
      </div>
    </div>

    <div class="levelup-section">
      <div class="levelup-section-header">
        <h4>${opts.gainsAbilityIncrease ? '5' : '4'}. Feats</h4>
        <button type="button" class="passed-button" onclick="onLevelUpAddFeat()">+ Add Feat</button>
      </div>
      <p class="levelup-hint">${escapeHtml(featHint)}</p>
      ${featInputsHtml}
      <datalist id="levelUpFeatsDatalist">
        ${opts.knownFeats.map(f => `<option value="${escapeHtml(f)}"></option>`).join('')}
      </datalist>
    </div>

    <div class="levelup-section">
      <h4>${opts.gainsAbilityIncrease ? '6' : '5'}. Spells, Maneuvers, Features &amp; Notes (Optional)</h4>
      <div class="levelup-optional-grid">
        <input type="text" class="advancement-input" placeholder="New Spells Known (e.g. 2: Glitterdust, 2: Mirror Image)" value="${escapeHtml(state.spellsKnownText)}" oninput="onLevelUpOptionalChange('spells', this.value)" />
        <input type="text" class="advancement-input" placeholder="New Maneuvers / Stances (comma-separated)" value="${escapeHtml(state.maneuversText)}" oninput="onLevelUpOptionalChange('maneuvers', this.value)" />
        <input type="text" class="advancement-input" placeholder="New Special Abilities / Features (comma-separated)" value="${escapeHtml(state.specialAbilitiesText)}" oninput="onLevelUpOptionalChange('features', this.value)" />
        <input type="text" class="advancement-input" placeholder="Additional Advancement Notes" value="${escapeHtml(state.notes)}" oninput="onLevelUpOptionalChange('notes', this.value)" />
      </div>
    </div>

    <div class="levelup-preview-box">
      <div class="levelup-preview-label">Advancement Log Entry Preview:</div>
      <code id="levelUpLogPreview">${escapeHtml(previewLine)}</code>
    </div>

    <div class="modal-actions">
      <button type="button" id="confirmLevelUpBtn" class="hpbutton" onclick="submitLevelUp()">Confirm Level Up</button>
      <button type="button" class="modal-cancel-btn" onclick="closeLevelUpDialog()">Cancel</button>
    </div>
  `;
}

function updateLivePreviewOnly(): void {
  if (!dialogState) return;
  const previewEl = document.getElementById('levelUpLogPreview');
  if (previewEl) {
    previewEl.textContent = buildPreviewLogLine(dialogState);
  }
}

export function openLevelUpDialog(skipXpCheck = false): void {
  if (!characterRep?.docId) return;
  const modal = document.getElementById('levelUpModal');
  const body = document.getElementById('levelUpModalBody');
  if (!modal || !body) return;

  modal.style.display = 'flex';
  body.innerHTML = '<h2>Loading Level-Up Options...</h2>';

  (google.script.run
    .withSuccessHandler((opts: LevelUpOptionsRep | any) => {
      if (!opts || opts.error) {
        alert(opts?.errorMessage || 'Failed to load Level-Up options.');
        closeLevelUpDialog();
        return;
      }
      const defaultClass = opts.currentClasses[0] || opts.allClasses[0];
      const defaultRoll = Math.ceil(defaultClass.hitDieSides / 2);
      const expectedFeats =
        (opts.gainsStandardFeat ? 1 : 0) +
        (defaultClass.bonusFeatLevels.includes(defaultClass.nextLevel) ? 1 : 0);

      dialogState = {
        options: opts,
        skipXpCheck,
        selectedClassName: defaultClass.name,
        hpRoll: defaultRoll,
        abilityIncrease: opts.gainsAbilityIncrease ? 'Str' : null,
        skillIncreases: {},
        addedSkills: [],
        feats: expectedFeats > 0 ? Array(expectedFeats).fill('') : [],
        specialAbilitiesText: '',
        spellsKnownText: '',
        maneuversText: '',
        notes: ''
      };
      renderLevelUpModalBody();
    })
    .withFailureHandler((err: any) => {
      console.error('Error loading Level-Up options:', err);
      alert('Error loading Level-Up options: ' + (err?.message || err));
      closeLevelUpDialog();
    }) as any)
    .GetLevelUpOptions(characterRep.docId);
}

export function closeLevelUpDialog(): void {
  const modal = document.getElementById('levelUpModal');
  if (modal) modal.style.display = 'none';
  dialogState = null;
}

export function onLevelUpClassChange(className: string): void {
  if (!dialogState) return;
  dialogState.selectedClassName = className;
  const cls = getSelectedClassOption(dialogState);
  dialogState.hpRoll = Math.min(dialogState.hpRoll, cls.hitDieSides);
  dialogState.skillIncreases = {};
  const expectedFeats =
    (dialogState.options.gainsStandardFeat ? 1 : 0) +
    (cls.bonusFeatLevels.includes(cls.nextLevel) ? 1 : 0);
  if (expectedFeats > dialogState.feats.length) {
    while (dialogState.feats.length < expectedFeats) dialogState.feats.push('');
  }
  renderLevelUpModalBody();
}

export function onLevelUpAbilitySelect(ability: AbilityName): void {
  if (!dialogState) return;
  dialogState.abilityIncrease = ability;
  renderLevelUpModalBody();
}

export function onLevelUpHpRollChange(val: string): void {
  if (!dialogState) return;
  const cls = getSelectedClassOption(dialogState);
  const parsed = parseInt(val, 10);
  if (!isNaN(parsed)) {
    dialogState.hpRoll = Math.max(1, Math.min(cls.hitDieSides, parsed));
    const baseCon = dialogState.options.baseAbilities.Con ?? 10;
    const baseConMod = getMod(baseCon);
    const effCon = dialogState.abilityIncrease === 'Con' ? baseCon + 1 : baseCon;
    const effConMod = getMod(effCon);
    const retroHp = Math.max(0, (effConMod - baseConMod) * dialogState.options.currentLevel);
    const totalHpGain = Math.max(1, dialogState.hpRoll + effConMod) + retroHp;
    const previewEl = document.getElementById('levelUpHpPreview');
    if (previewEl) {
      previewEl.innerHTML = `Gain: <strong>+${totalHpGain} HP</strong> (${dialogState.options.currentHp.max} → ${dialogState.options.currentHp.max + totalHpGain})${retroHp > 0 ? ` <em>incl. +${retroHp} retro Con</em>` : ''}`;
    }
    updateLivePreviewOnly();
  }
}

export function onLevelUpRollHitDie(): void {
  if (!dialogState) return;
  const cls = getSelectedClassOption(dialogState);
  const btn = document.getElementById('levelUpRollHdBtn') as HTMLButtonElement | null;
  if (btn) {
    btn.disabled = true;
    btn.textContent = '🎲 Rolling...';
  }

  const roomId = (dialogState.options.rolzRoomId || '').trim();
  const formula = `#${cls.hd} #Level ${dialogState.options.newLevel} ${cls.name} HP`;

  (google.script.run
    .withSuccessHandler((respStr: string) => {
      if (btn) {
        btn.disabled = false;
        btn.textContent = `🎲 Roll ${cls.hd}`;
      }
      try {
        const res = JSON.parse(respStr);
        const val = parseInt(res?.message?.content?.items?.[0]?.result, 10);
        if (!isNaN(val) && dialogState) {
          dialogState.hpRoll = Math.max(1, Math.min(cls.hitDieSides, val));
          renderLevelUpModalBody();
        }
      } catch (e) {
        console.error('Failed to parse HD roll:', e);
      }
    })
    .withFailureHandler(() => {
      if (btn) {
        btn.disabled = false;
        btn.textContent = `🎲 Roll ${cls.hd}`;
      }
      if (dialogState) {
        dialogState.hpRoll = Math.floor(Math.random() * cls.hitDieSides) + 1;
        renderLevelUpModalBody();
      }
    }) as any)
    .PostRollToRolz(roomId, formula, dialogState.options.characterName);
}

export function onLevelUpSkillDelta(skillName: string, delta: number): void {
  if (!dialogState) return;
  const cur = dialogState.skillIncreases[skillName] || 0;
  const next = Math.max(0, Math.round((cur + delta) * 2) / 2);
  if (next === 0) {
    delete dialogState.skillIncreases[skillName];
  } else {
    dialogState.skillIncreases[skillName] = next;
  }
  renderLevelUpModalBody();
}

export function onLevelUpAddSkill(): void {
  if (!dialogState) return;
  const sel = document.getElementById('levelUpNewSkillSelect') as HTMLSelectElement | null;
  const name = sel?.value?.trim();
  if (!name) return;
  if (!dialogState.addedSkills.includes(name)) {
    dialogState.addedSkills.push(name);
  }
  renderLevelUpModalBody();
}

export function onLevelUpAddFeat(): void {
  if (!dialogState) return;
  dialogState.feats.push('');
  renderLevelUpModalBody();
}

export function onLevelUpRemoveFeat(index: number): void {
  if (!dialogState) return;
  dialogState.feats.splice(index, 1);
  renderLevelUpModalBody();
}

export function onLevelUpFeatInput(index: number, value: string): void {
  if (!dialogState) return;
  dialogState.feats[index] = value;
  updateLivePreviewOnly();
}

export function onLevelUpOptionalChange(field: 'spells' | 'maneuvers' | 'features' | 'notes', value: string): void {
  if (!dialogState) return;
  if (field === 'spells') dialogState.spellsKnownText = value;
  else if (field === 'maneuvers') dialogState.maneuversText = value;
  else if (field === 'features') dialogState.specialAbilitiesText = value;
  else if (field === 'notes') dialogState.notes = value;
  updateLivePreviewOnly();
}

export function submitLevelUp(): void {
  if (!dialogState || !characterRep?.docId) return;
  const state = dialogState;
  const confirmBtn = document.getElementById('confirmLevelUpBtn') as HTMLButtonElement | null;
  if (confirmBtn) {
    confirmBtn.disabled = true;
    confirmBtn.textContent = 'Saving...';
  }

  const choices: LevelUpChoices = {
    className: state.selectedClassName,
    hpRoll: state.hpRoll,
    ...(state.abilityIncrease ? { abilityIncrease: state.abilityIncrease } : {}),
    skillIncreases: state.skillIncreases,
    feats: state.feats.map(f => f.trim()).filter(Boolean),
    specialAbilities: parseCommaList(state.specialAbilitiesText),
    spellsKnown: parseSpellsText(state.spellsKnownText),
    maneuvers: parseCommaList(state.maneuversText),
    notes: state.notes.trim(),
    skipXpCheck: state.skipXpCheck
  };

  (google.script.run
    .withSuccessHandler((updatedRep: any) => {
      if (updatedRep && updatedRep.error) {
        if (confirmBtn) {
          confirmBtn.disabled = false;
          confirmBtn.textContent = 'Confirm Level Up';
        }
        alert(updatedRep.errorMessage || 'Level-Up failed.');
        return;
      }
      closeLevelUpDialog();
      onCharacterRepresentation(updatedRep);
    })
    .withFailureHandler((err: any) => {
      if (confirmBtn) {
        confirmBtn.disabled = false;
        confirmBtn.textContent = 'Confirm Level Up';
      }
      console.error('Error applying level-up:', err);
      alert('Error applying level-up: ' + (err?.message || err));
    }) as any)
    .LevelUpCharacter(characterRep.docId, choices);
}
