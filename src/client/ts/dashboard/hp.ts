import { characterRep } from '../state';
import { addTooltip, onCharacterRepresentation } from '../character_script';

export type HealthStateKey =
  | 'healthy'
  | 'wounded'
  | 'critical'
  | 'staggered'
  | 'unconscious'
  | 'disabled'
  | 'dying'
  | 'dead';

export interface HealthStateInfo {
  state: HealthStateKey;
  label: string;
  cssClass: string;
  tooltip: string;
}

const HP_STATE_CLASSES: string[] = [
  'hp-state-healthy',
  'hp-state-wounded',
  'hp-state-critical',
  'hp-state-staggered',
  'hp-state-unconscious',
  'hp-state-disabled',
  'hp-state-dying',
  'hp-state-dead'
];

/**
 * Resolves the D&D 3.5e health state (PHB p. 145-146) and descriptive tooltip
 * from current HP, max HP, nonlethal damage, and temporary HP.
 */
export function getHealthStateInfo(
  currentHp: number,
  maxHp: number,
  nonlethalDamage = 0,
  temporaryHp = 0
): HealthStateInfo {
  const safeMax = Math.max(1, maxHp);
  const pct = Math.max(0, Math.round((currentHp / safeMax) * 100));
  const extras: string[] = [];
  if (temporaryHp > 0) extras.push(`+${temporaryHp} temp HP`);
  if (nonlethalDamage > 0) extras.push(`${nonlethalDamage} nonlethal`);
  const extraStr = extras.length > 0 ? ` [${extras.join(', ')}]` : '';
  const summary = `${currentHp}/${maxHp} HP (${pct}%)${extraStr}`;

  if (currentHp <= -10) {
    return {
      state: 'dead',
      label: 'Dead',
      cssClass: 'hp-state-dead',
      tooltip: `Dead — ${summary}\nAt -10 HP or lower, the character is dead. Requires Raise Dead, Resurrection, or similar magic to return to life (PHB p. 145).`
    };
  }

  if (currentHp <= -1) {
    return {
      state: 'dying',
      label: 'Dying',
      cssClass: 'hp-state-dying',
      tooltip: `Dying — ${summary}\nUnconscious and near death (-1 to -9 HP). Lose 1 HP each round unless stabilized (10% chance per round, DC 15 Heal check, or any magical healing). At -10 HP the character dies (PHB p. 145).`
    };
  }

  if (currentHp === 0) {
    return {
      state: 'disabled',
      label: 'Disabled',
      cssClass: 'hp-state-disabled',
      tooltip: `Disabled — ${summary}\nAt 0 HP you may take only a single move or standard action each round (not both, nor full-round actions). Performing a standard (strenuous) action deals 1 point of damage after the action, dropping you to -1 HP and Dying (PHB p. 145).`
    };
  }

  if (nonlethalDamage > currentHp) {
    return {
      state: 'unconscious',
      label: 'Unconscious (Nonlethal)',
      cssClass: 'hp-state-unconscious',
      tooltip: `Unconscious — ${summary}\nNonlethal damage exceeds current HP. You fall unconscious and are helpless (Dex 0, -4 AC vs. melee) until nonlethal damage is healed below current HP (PHB p. 146).`
    };
  }

  if (nonlethalDamage > 0 && nonlethalDamage === currentHp) {
    return {
      state: 'staggered',
      label: 'Staggered (Nonlethal)',
      cssClass: 'hp-state-staggered',
      tooltip: `Staggered — ${summary}\nNonlethal damage equals current HP. You may take only a single move action or standard action each round, not both (nor full-round actions) (PHB p. 146).`
    };
  }

  const ratio = currentHp / safeMax;
  if (ratio <= 0.25) {
    return {
      state: 'critical',
      label: 'Critically Wounded',
      cssClass: 'hp-state-critical',
      tooltip: `Critically Wounded — ${summary}\nSeverely injured (25% HP or less). Still able to act normally, but at 0 HP you become Disabled and at -1 to -9 HP you are Dying (PHB p. 145).`
    };
  }

  if (ratio <= 0.5) {
    return {
      state: 'wounded',
      label: 'Wounded',
      cssClass: 'hp-state-wounded',
      tooltip: `Wounded — ${summary}\nAt or below half hit points. In D&D 3.5e you suffer no combat penalties while above 0 HP (PHB p. 145).`
    };
  }

  return {
    state: 'healthy',
    label: 'Healthy',
    cssClass: 'hp-state-healthy',
    tooltip: `Healthy — ${summary}\nUnimpaired. No hit point penalties (PHB p. 145).`
  };
}

/**
 * Updates the HP <meter> thresholds, color state class, and PHB tooltip.
 */
export function updateHpMeter(
  hpMeter: HTMLMeterElement | null,
  currentHp: number,
  maxHp: number,
  nonlethalDamage = 0,
  temporaryHp = 0
): HealthStateInfo {
  const info = getHealthStateInfo(currentHp, maxHp, nonlethalDamage, temporaryHp);
  if (!hpMeter) return info;

  const safeMax = Math.max(1, maxHp);
  hpMeter.min = 0;
  hpMeter.max = safeMax;
  hpMeter.value = Math.max(0, Math.min(safeMax, currentHp));
  hpMeter.optimum = safeMax;
  hpMeter.high = safeMax * 0.5;
  hpMeter.low = safeMax * 0.25;

  if (hpMeter.classList) {
    hpMeter.classList.remove(...HP_STATE_CLASSES);
    hpMeter.classList.add(info.cssClass);
  }

  addTooltip(hpMeter, info.tooltip);
  return info;
}

export function PromprForPositiveInteger(message) {
  const amount = prompt(message, '1');

  if (amount === null || amount === '') {
    return { error: true, message: 'User cancelled' };
  }
  const result = parseInt(amount);
  if (Number.isNaN(result) || result <= 0) {
    alert('Please enter a valid positive integer.');
    return { error: true, message: 'invalid input' };
  }

  return { error: false, result: result };
}

/**
 * Shows the Inflict Damage modal.
 */
export function showInflictModal() {
  const modal = document.getElementById('inflictModal');
  if (!modal) return;

  const titleEl = document.getElementById('inflictModalTitle');
  if (titleEl && characterRep && characterRep.name) {
    titleEl.textContent = `Inflict Damage on ${characterRep.name}`;
  }

  const physicalInput = document.getElementById('damagePhysical') as HTMLInputElement;
  if (physicalInput) physicalInput.value = '';

  const energyIds = ['damageAcid', 'damageCold', 'damageElectricity', 'damageFire', 'damageSonic', 'damageNonlethal'];
  energyIds.forEach(id => {
    const el = document.getElementById(id) as HTMLInputElement;
    if (el) el.value = '';
  });

  const container = document.getElementById('additionalDamageTypesContainer');
  const icon = document.getElementById('toggleAdditionalDamageIcon');
  if (container) container.style.display = 'none';
  if (icon) icon.textContent = '▶';

  modal.style.display = 'block';

  if (physicalInput) {
    setTimeout(() => physicalInput.focus(), 50);
  }
}

/**
 * Closes the Inflict Damage modal.
 */
export function closeInflictModal() {
  const modal = document.getElementById('inflictModal');
  if (modal) {
    modal.style.display = 'none';
  }
}

/**
 * Toggles the extendable additional damage types section.
 */
export function toggleAdditionalDamageTypes() {
  const container = document.getElementById('additionalDamageTypesContainer');
  const icon = document.getElementById('toggleAdditionalDamageIcon');
  if (!container) return;

  const isHidden = container.style.display === 'none';
  container.style.display = isHidden ? 'block' : 'none';
  if (icon) {
    icon.textContent = isHidden ? '▼' : '▶';
  }
}

/**
 * Submits the inflicted damage (physical only for now).
 */
export function submitInflictDamage() {
  const physicalInput = document.getElementById('damagePhysical') as HTMLInputElement | null;
  const energyFields: Array<{ id: string; key: string; label: string }> = [
    { id: 'damageAcid', key: 'acid', label: 'Acid' },
    { id: 'damageCold', key: 'cold', label: 'Cold' },
    { id: 'damageElectricity', key: 'electricity', label: 'Electricity' },
    { id: 'damageFire', key: 'fire', label: 'Fire' },
    { id: 'damageSonic', key: 'sonic', label: 'Sonic' },
    { id: 'damageNonlethal', key: 'nonlethal', label: 'Nonlethal' }
  ];

  const parseField = (input: HTMLInputElement | null): { valid: boolean; value: number } => {
    const raw = input ? input.value.trim() : '';
    if (!raw) return { valid: true, value: 0 };
    if (!/^\d+$/.test(raw)) return { valid: false, value: 0 };
    const parsed = parseInt(raw, 10);
    return { valid: !isNaN(parsed) && parsed >= 0, value: parsed };
  };

  const physParsed = parseField(physicalInput);
  if (!physParsed.valid) {
    alert('Please enter a valid non-negative integer for physical damage.');
    if (physicalInput) physicalInput.focus();
    return;
  }

  const energyDamage: Record<string, number> = {};
  let totalEntered = physParsed.value;

  for (const field of energyFields) {
    const el = document.getElementById(field.id) as HTMLInputElement | null;
    const parsed = parseField(el);
    if (!parsed.valid) {
      alert(`Please enter a valid non-negative integer for ${field.label} damage.`);
      if (el) el.focus();
      return;
    }
    if (parsed.value > 0) {
      energyDamage[field.key] = parsed.value;
      totalEntered += parsed.value;
    }
  }

  if (totalEntered <= 0) {
    alert('Please enter a positive integer for at least one damage type (physical or energy).');
    if (physicalInput) physicalInput.focus();
    return;
  }

  closeInflictModal();

  console.log(`Inflicting ${physParsed.value} physical and`, energyDamage, `energy damage to ${characterRep?.name}`);

  google.script.run
    .withSuccessHandler(onCharacterRepresentation)
    .withFailureHandler(function (error) {
      console.error('Error calling server function:', error);
      alert('Error inflicting damage: ' + error.message);
    })
    .UpdateHp(characterRep.docId, physParsed.value, 'inflict', energyDamage);
}

/**
 * Inflicts damage on the character (entry point for Inflict button).
 */
export function inflict() {
  showInflictModal();
}

export function cure() {
  const promptResult = PromprForPositiveInteger(`How much damage to cure on ${characterRep.name}?`);
  if (promptResult.error) {
    alert(promptResult.message);
    return;
  }
  const damageAmount = promptResult.result;

  console.log(`Curing ${damageAmount} damage to ${characterRep.name}`);

  google.script.run
    .withSuccessHandler(onCharacterRepresentation)
    .withFailureHandler(function (error) {
      console.error('Error calling server function:', error);
      alert('Error curing damage: ' + error.message);
    })
    .UpdateHp(characterRep.docId, damageAmount, 'cure');
}

if (typeof window !== 'undefined') {
  window.addEventListener('click', function (event) {
    const inflictModal = document.getElementById('inflictModal');
    if (inflictModal && event.target === inflictModal) {
      inflictModal.style.display = 'none';
    }
  });

  window.addEventListener('keydown', function (event) {
    const inflictModal = document.getElementById('inflictModal');
    if (inflictModal && inflictModal.style.display === 'block') {
      if (event.key === 'Escape') {
        inflictModal.style.display = 'none';
      } else if (event.key === 'Enter') {
        const activeEl = document.activeElement;
        if (activeEl && inflictModal.contains(activeEl)) {
          event.preventDefault();
          submitInflictDamage();
        }
      }
    }
  });
}

