# D&D 3.5e Core Mechanics — Follow-Up Roadmap

This roadmap captures the remaining core D&D 3.5e rules properties and combat mechanics identified after completing the initial 7-phase D&D 3.5e roadmap and Offensive/Defensive Special Attack split.

---

## Tier 1 — High-Impact Core Properties

### Step M1: Melee & Ranged Touch Attack Bonuses *(Completed)*
* **Mechanics (PHB pp. 136, 141, 102):**
  * **Melee Touch:** `BAB + Str (or max(Str, Dex) with Weapon Finesse) + Size attack modifier + attackBonus + meleeAttackBonus`.
  * **Ranged Touch:** `BAB + Dex + Size attack modifier + attackBonus + rangedAttackBonus`.
* **Deliverables:** `TouchAttackBonus` property, registered `'Melee Touch'` / `'Ranged Touch'` targets, serialized on `CharacterRep`, and rollable pills with breakdown tooltips on the Dashboard.

### Step M2: Structured Defense Properties (Typed DR, Energy Resistances, SR & Miss Chance)
* **Typed Damage Reduction (`dr`):** Track bypass types (`DR 5/magic`, `DR 2/-`, `DR 10/silver`) and apply non-stacking best-DR selection per DMG p. 291.
* **Structured Energy Resistances:** Replace raw `character.resistances` string with `Record<EnergyType, ModifiableProperty>` so *Resist Energy* (10/20/30) and *Protection from Energy* cleanly stack/override item resistances in `InflictDamage`.
* **Miss Chance (`missChance`):** Track highest active non-stacking miss chance % (`Concealment` 20%, `Total Concealment` 50%, *Blur* 20%, *Displacement* 50%, *Blink* 50%).
* **UI:** Surface active `DR`, `SR`, `Energy Resistances`, and `Miss Chance` clearly on the Dashboard.

### Step M3: Arcane Spell Failure (ASF) & Caster Level Checks (`1d20 + CL`)
* **ASF (PHB p. 122):** Sum equipped armor & shield `asf` (with Mithral `-10%`, Bard/Beguiler light-armor exemptions, `[Still]` metamagic bypass, and `Deafened` `20%` verbal failure) and display on arcane caster classes.
* **Caster Level Check (`1d20 + CL`):** Expose rollable CL check per caster class (including `Spell Penetration` / `Greater Spell Penetration` `+2/+4`) for overcoming SR and *Dispel Magic*.

### Step M4: Uncanny Dodge (`retainsDexWhenFlatFooted`)
* **Mechanics (PHB p. 50):** Rogues (lvl 4+), Barbarians (lvl 2+), and Shadowdancers (lvl 2+) retain their Dexterity bonus to AC when flat-footed or struck by an invisible attacker, while still losing Dex to AC when immobilized/helpless/stunned.
* **Code:** Add `retainsDexWhenFlatFooted: boolean` on `ArmorClass` and set it from class progression.

### Step M5: Space & Natural Reach (`space`, `reach`)
* **Mechanics (PHB p. 149, Table 8-4):** Track creature `space` (5 ft., 10 ft., 15 ft.) and natural `reach` on `CreatureSize` (dynamically scaling with `Enlarge Person` / `Reduce Person`), plus `isReach` flag on reach weapons (`Glaive`, `Longspear`, `Spiked Chain`, `Kusarigama`).

---

## Tier 2 — Core Combat & Action Economy Mechanics

### Step M6: One-Handed `[2H]` Grip Toggle & Thrown Weapon Mode
* **2H Grip (PHB p. 113):** Allow wielding one-handed melee weapons two-handed when the off-hand is free (`1.5× Str` damage and `2:1 Power Attack`).
* **Thrown Mode:** Expose ranged thrown attack profile (`Dex + rangedAttackBonus`, `Str` damage, range increment) for melee weapons with a `rangeIncrement` (`Dagger`, `Shortspear`, `Throwing Axe`, `Javelin`, `Light Hammer`).

### Step M7: Condition-Driven Action Economy Restrictions
* Visually disable/flag restricted round actions and Charge/Run controls when conditions apply (`Disabled`/`Staggered` → 1 Move or Standard, no Full-Round; `Nauseated` → Move only; `Stunned`/`Paralyzed`/`Unconscious`/`Cowering` → no actions; `Fatigued`/`Exhausted`/`Entangled` → no Charge/Run).

### Step M8: Contextual Save & Situational AC Tooltips
* **Saves:** Surface conditional save bonuses (Dwarf `+2 vs poison/spells`, Elf `+2 vs enchantment`, Halfling `+2 morale vs fear`, `Evasion`, `Improved Evasion`, `Mettle`) inside the Dashboard Saves card tooltips.
* **Situational AC:** Properly distinguish `Prone` (`-4 AC vs melee`, `+4 AC vs ranged`) and `Soft Cover` (`+4 AC vs ranged only`).

---

## Tier 3 — Secondary Core Sheet Properties

### Step M9: Additional Movement Modes & Run Multiplier
* Track separate `fly` (with maneuverability), `swim`, `climb`, and `burrow` speeds alongside land `speed`, plus `Run` multiplier (`×4`, `×3` in heavy armor, `×5` with `Run` feat).

### Step M10: Structured Active Senses
* Track active senses (`Darkvision`, `Low-Light Vision`, `See Invisibility`, `Blindsense`, `Scent`) from race, header, items, and active spells.

### Step M11: Dying Stabilization & Concentration DC Helper
* Prompt `-1 HP` / `10%` stabilization check on `OnRoundsElapsed` when `Dying` (`-1` to `-9 HP`).
* Add quick `Concentration` roll reference (`DC 15 + spell level` for casting defensively, `10 + damage + spell level`).
