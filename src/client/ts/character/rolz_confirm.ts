export type ConfirmationKind = 'crit' | 'fumble';

export interface RolzRollItem {
  input?: string;
  result?: string | number;
  details?: string;
  pre?: string;
  post?: string;
  comment?: string;
}

/**
 * Parses the minimum natural d20 roll that threatens a critical hit from a weapon's
 * crit string (e.g. "19-20X2" -> 19, "18-20/x2" -> 18, "15-20X2" -> 15, "X3" -> 20).
 */
export function parseCritMinFromCritString(critStr?: string | null): number {
  if (!critStr) return 20;
  const rangeMatch = String(critStr).match(/(\d+)\s*-\s*20/);
  if (rangeMatch) {
    const min = parseInt(rangeMatch[1], 10);
    if (!isNaN(min) && min >= 2 && min <= 20) {
      return min;
    }
  }
  return 20;
}

/**
 * Extracts the natural d20 roll (1..20) from a Rolz API roll item.
 * Returns null for non-d20 rolls (such as weapon damage rolls).
 */
export function extractNaturalD20(item?: RolzRollItem | null): number | null {
  if (!item) return null;
  const input = (item.input || '').trim();
  const d20Match = input.match(/^(?:1)?d20(?:\s*([+-])\s*(\d+))?$/i);
  if (!d20Match) {
    return null;
  }

  // Primary: parse leading natural die value from Rolz details string, e.g. "(20 +12)", "(1 -2)", "(19 +8)"
  if (item.details) {
    const detailsMatch = item.details.match(/\(\s*(\d{1,2})\b/);
    if (detailsMatch) {
      const nat = parseInt(detailsMatch[1], 10);
      if (nat >= 1 && nat <= 20) {
        return nat;
      }
    }
  }

  // Fallback: derive from total result minus modifier
  const total = typeof item.result === 'number' ? item.result : parseInt(String(item.result ?? ''), 10);
  if (!isNaN(total)) {
    const sign = d20Match[1] === '-' ? -1 : 1;
    const mod = d20Match[2] ? parseInt(d20Match[2], 10) * sign : 0;
    const derived = total - mod;
    if (derived >= 1 && derived <= 20) {
      return derived;
    }
  }

  return null;
}

/**
 * Determines whether a natural d20 attack roll requires a Crit or Fumble confirmation roll.
 */
export function evaluateAttackConfirmation(natD20: number | null, critMin: number = 20): ConfirmationKind | null {
  if (natD20 === null || natD20 < 1 || natD20 > 20) return null;
  const clampedCritMin = Math.max(2, Math.min(20, critMin));
  if (natD20 >= clampedCritMin) return 'crit';
  if (natD20 === 1) return 'fumble';
  return null;
}

/**
 * Builds the Rolz confirmation roll command preserving the exact d20±bonus expression
 * and prefixing the comment label with "Crit Confirm" or "Fumble Confirm".
 * Example: "#d20+15 #Waraxe Attack" -> "#d20+15 #Crit Confirm - Waraxe Attack"
 */
export function buildConfirmationRollMessage(originalRollMessage: string, kind: ConfirmationKind): string {
  const trimmed = (originalRollMessage || '').trim();
  const prefix = kind === 'crit' ? 'Crit Confirm' : 'Fumble Confirm';
  if (!trimmed) return `#d20 #${prefix}`;

  const parts = trimmed.split(/\s+/).filter(Boolean);
  const diceToken = parts[0]; // e.g. "#d20+15"
  const rawLabel = parts.slice(1).join(' ').replace(/^#/, '').trim();
  if (rawLabel) {
    return `${diceToken} #${prefix} - ${rawLabel}`;
  }
  return `${diceToken} #${prefix}`;
}

/**
 * Extracts the raw dice expression (without leading '#') from a Rolz roll command,
 * e.g. "#d20+11 #Unarmed Attack" -> "d20+11".
 */
export function extractDiceExpression(rollMessage: string): string {
  const trimmed = (rollMessage || '').trim();
  if (!trimmed) return 'd20';
  const firstToken = trimmed.split(/\s+/)[0];
  return firstToken.startsWith('#') ? firstToken.substring(1) : firstToken;
}

/**
 * Extracts the human-readable label from a Rolz roll command,
 * e.g. "#d20+11 #Unarmed Flurry Attack" -> "Unarmed Flurry Attack".
 */
export function extractRollLabel(rollMessage: string, fallback: string = ''): string {
  const trimmed = (rollMessage || '').trim();
  if (!trimmed) return fallback;
  const parts = trimmed.split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return fallback;
  const rawLabel = parts.slice(1).join(' ').replace(/^#/, '').trim();
  return rawLabel || fallback;
}

/**
 * Builds a single multi-roll Rolz API message so multiple attacks (or multiple confirmation rolls)
 * are evaluated in ONE HTTP POST instead of triggering Rolz.org rate limits.
 * Example: "Unarmed Attack: [d20+11] | Unarmed Flurry Attack: [d20+11] | Unarmed Attack (2nd): [d20+6]"
 */
export function buildBatchedRolzMessage(entries: Array<{ label: string; rollMessage: string }>): string {
  return entries
    .map(entry => `${entry.label}: [${extractDiceExpression(entry.rollMessage)}]`)
    .join(' | ');
}
