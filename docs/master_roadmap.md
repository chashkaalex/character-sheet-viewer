# Character Sheet Viewer — Master Roadmap

> **Single Source of Truth** tracking all development vectors, current completion status, and upcoming priorities across the Character Sheet Viewer (D&D 3.5e).
>
> **Current Baseline:** `103` local Jest suites (`507` tests) passing · `23` classes · `7` core races · `0` ESLint errors · Vite + single-file GAS bundle (`dist/server/code.gs`) + Firebase RTDB cache & sync live.

---

## Executive Progress Dashboard

| Priority | Vector | Status | Progress | Next Immediate Action |
| :---: | :--- | :--- | :---: | :--- |
| **Done** | **Vector 0 — Push-Based Bookkeeping & DAG Resolution** | **Complete** | `100%` (4/4 phases) | Complete: `Character.hooks: HookRegistry` (`HookToken<TApi>` in `src/server/character/hooks/`), 2-phase `BOOKING` → leaves-to-root `RESOLVING`, co-located class actions, boundary + permutation guardrails, `AGENTS.md` rule. |
| **Done** | **Vector 1 — IRL Party Onboarding: Nerixina & Azim** | **Complete** | `100%` (2/2 done) | Both Azim and Nerixina onboarded with full D&D 3.5e rules, zero parse warnings, and E2E + permutation tests. |
| **#1 (NOW)** | **Vector 2 — DM's View & Party Combat Roster** | **Planned** | `0%` (0/5 phases) | Phase 1: `Combatant` types, Firebase `combat` rules, `combat_roster.ts` + tests. |
| **#3** | **Vector 3 — D&D 3.5e Core Mechanics Follow-Up (`M1–M11`)** | **In Progress** | `9%` (1/11 steps) | Tier 1: `M2` Structured Defenses (Typed DR, Energy Resistances, Miss Chance), `M3` ASF & CL checks, `M4` Uncanny Dodge, `M5` Space & Reach. |
| **#4** | **Vector 4 — Full-Lifecycle Gold-Standard Test Suite** | **Stage 1 Done** | `45%` (Stage 1/3) | Stage 2: Remaining 7 PHB base classes, Tome of Battle, non-Human races, and Multiclass/PrC lifecycles. |
| **#5** | **Vector 5 — Character Progression (XP & Level-Up)** | **Core Complete** | `90%` | Remaining campaign-play polish: in-app Add/Buy Item, dynamic `Prepared Spells:` sync on Int/Wis gear swaps, live sheet `Advancement:` rollout. |
| **Done** | **Vector 6 — RTDB-First Cache, Async Sync & Build** | **Complete** | `100%` | Complete & deployed (`characters/$docId`, `pendingOps`, event-driven flush, Firebase CLI in `npm run deploy`). |
| **Done** | **Vector 7 — Foundational Engine, Party Sheets & UI** | **Complete** | `100%` | Initial 7-phase D&D 3.5 engine, Thror/Bess/Morty/Dein sheets, Rolz integration, Quick Actions, mobile UX. |

---

## Vector 0 — Push-Based Entity Bookkeeping & Leaves-to-Root DAG Resolution *(Completed)*

**Goal:** Ensure core domain entities (`Weapon`, `ArmorClass`, `Speed`, `Twf`, `FullAttack`, `SpellCasting`, `LevelUp`, `CharacterManipulation`) never pull concrete Class/Race/Feat/Item/Status names, and guarantee 100% parse-order independence via Two-Phase Unordered Booking + Leaves-to-Root DAG Resolution.

- [x] **Phase 1 — `HookRegistry`, `BOOKING`/`RESOLVING` Guards & Lazy `BaseProperty` Resolution:** `hooks/hook_registry.ts` (`Character.hooks: HookRegistry`, `HookToken<TApi>`, `BOOKING` premature-read guard + `RESOLVING` cycle detector), lazy memoized `BaseProperty`/`ModifiableProperty` resolution, pre-seeded property shells, order-independent `ParseCharacter()`.
- [x] **Phase 2 — Encapsulated `HookToken`s Across All Mutable Domains (All 15 Pull Sites):** `WEAPON_HOOKS` & `UNARMED_HOOKS`, `TWF_HOOKS`, `FULL_ATTACK_HOOKS`, `ARMOR_CLASS_HOOKS`, `MOVEMENT_HOOKS`, `LIFECYCLE_HOOKS`, `SPELLCASTING_HOOKS`, and `ModifiableProperty` pools (`bonusSkillPointsPerLevel`, predeclared `Inspire *` properties) — zero subsystem-specific `book*` methods on `Character`.
- [x] **Phase 3 — Class Action Co-Location & Shared Action Properties:** Co-located all class-owned actions out of `actions_effects.ts` into `src/server/classes_data/*.ts` (including `dwarven_defender.ts`); drove `Fighting Defensively`, `Total Defense`, and `Stunning Fist` via `ModifiableProperty` pools.
- [x] **Phase 4 — Permanent Guardrails & Documentation:** `architecture_push_boundaries.test.ts` (static boundary scan + parser-order permutation proof on Thror/Bess/Morty/Dein/Azim + cycle/booking guard tests) + permanent architecture rule in `AGENTS.md`.

---

## Vector 1 (Priority #1) — IRL Party Onboarding: Nerixina & Azim

**Goal:** Bring the final two IRL party members onto the app with playable, validated T&E sheets, full D&D 3.5 rule support for their classes/feats/items/spells, and dedicated regression test suites.

### 1A. Azim ("Azimock Silwani") — `Human Swashbuckler 3 / Fighter 2 / Dervish 8` *(Completed)*
- **T&E Sheet:** [Azim T&E](https://docs.google.com/document/d/1aVn7Y2WDbOx3UmT95Ta4cFJid9W7JgHqeZHD_r98JjY/edit) (`1aVn7Y2WDbOx3UmT95Ta4cFJid9W7JgHqeZHD_r98JjY`)
- [x] **Classes:**
  - [x] `Swashbuckler` (*Complete Warrior*, p. 11): Full BAB, d10 HD, Good Fort, 4+Int skills, Lv 1 *Weapon Finesse*, Lv 2 *Grace (+1 Ref)*, Lv 3 *Insightful Strike* (`+Int` mod to damage with finessable weapons).
  - [x] `Dervish` (*Complete Warrior*, p. 25): Full BAB, d10 HD, Good Ref & Will, 4+Int skills, *AC Bonus* (`+1/+2/+3`), *Slashing Blades* (treat Scimitars/Great Scimitars as light weapons for TWF & Weapon Finesse), *Dervish Dance* (`4/day`, `+4 Atk / +4 Dmg` at Lv 8), *Fast Movement (+15 ft.)*, *Improved Reaction (+2 Init)*, *Elaborate Parry (+4 AC fighting defensively)*, *Movement Mastery*.
- [x] **Weapons & Gear:**
  - [x] `Great Scimitar` (*Sandstorm*: `1d8`, `18-20/x2`), `Desert Throwing Knife`, `Ancestral Great Scimitar +2` (*Defending* `-2 Atk / +2 AC` toggleable action, `1/day Fireball 7d6 DC 19`, `3/day Fiery Slash`), `Dragon Scale Lamellar (Breastplate)` (`Light`, `+7 Armor`, `+4 Max Dex`).
- [x] **Feats, Maneuvers & Flaws/Traits:**
  - [x] `Desert Wind Dodge` (*ToB*: `+1 AC / +1 fire dmg` when moving 10+ ft.), `Melee Weapon Mastery (Scimitars)` (*PHB II*: `+2 Atk / +2 Dmg`), `Martial Study (Burning Blade)` (`1/day`, `+1d6 + IL` fire damage), `Sand Dancer`, `Weapon Familiarity (Sandstorm)`.
  - [x] Traits/Flaws: `Plucky` (`-1 Fort, +1 Will`), `Reckless` (`-1 melee Atk, +1 melee Dmg`), `Hot-blooded`, `Ancestral Codex`.
- [x] **Sheet Normalization & Tests:**
  - [x] Normalized Azim T&E GDoc formatting (`Hp: 112/112`, one ability/skill per line, single `AC:` header, `Battle Gear:` / `Possessions:` split, `Advancement:` section with party XP history).
  - [x] Created `azim_test.txt` (leaving mock `azeem_test.txt` untouched) + `azim_character.test.ts` verifying Attack, Full Attack (TWF + Dervish Dance + Insightful Strike), AC, Saves, Speed, Skills, and Maneuvers.

### 1B. Nerixina ("Nerixina Amalahr / Saura") — `Gray Elf Wizard 5 / Master Specialist 3 / Mage of the Arcane Order 5` *(Completed)*
- **T&E Sheet:** [Nerixina T&E](https://docs.google.com/document/d/1XGOH117VMevTg48cAIHXNx6j3QLmBHvtGn8T79b0Mmk/edit) (`1XGOH117VMevTg48cAIHXNx6j3QLmBHvtGn8T79b0Mmk`)
- [x] **Classes & Variants:**
  - [x] `Master Specialist` (*Complete Mage*, p. 70): 1/2 BAB, d4 HD, Good Will, full arcane caster progression, *Skill Focus (Spellcraft)*, *Expanded Spellbook*, *Greater Spell Focus*, *School Esoterica*, *Caster Level Increase*.
  - [x] `Mage of the Arcane Order` (*Complete Arcane*, p. 48): 1/2 BAB, d4 HD, Good Will, full arcane caster progression, *Spellpool I/II/III*, *Bonus Metamagic Feat*, *Regent*.
  - [x] `Focused Specialist (Conjuration)` (*Complete Mage*, p. 34: `-1` general slot / `+3` Conjuration specialist slots per level) & `Banned Schools` via class-agnostic `SPELLCASTING_HOOKS` (`SlotPoolHook`, `subtitle`, `facets`).
  - [x] `Immediate Magic (Conjuration)` — **Abrupt Jaunt** (*PHB II*, p. 70: 10 ft. immediate teleport, `Int mod` times/day = `9/day` tracked action).
- [x] **Subrace, Feats, Traits & Gear:**
  - [x] Subrace prefix `Gray Elf` -> `Elf` racial traits.
  - [x] Feats: `Cooperative Spell` (`+0` metamagic), `Cloudy Conjuration`, `Metamagic School Focus (Conjuration)` (`3/day`), `Sculpt Spell` (`+1` metamagic), `Greater Spell Focus (Conjuration)`, `Spell Focus (Conjuration)` / `(Transmutation)`, `Dragonhunter`, `Point Blank Shot`.
  - [x] Flaws/Traits: `Noncombatant` (`-2` melee), `Passionate` (`+1 Fort, -1 Will`), `Banned Schools`.
  - [x] Items: `Bracers of Archery, Greater` (`+2` Atk / `+1` Dmg with bows via `WEAPON_HOOKS`), `Boots of Long Stepping` (`3/day`), `Robe of Greater Resistance +2`, `Magic Pearl of Power (1st level)` (`1/day`), `Masterwork Composite Elvencraft Longbow` (`+13` Atk / `1d8+1` Dmg by the book).
  - [x] 58 Spell Compendium / PHB II / supplemental spellbook entries in `SpellsData` & `Wizard.spellCastingData.spells` (including `Mage Armor, Greater` `+6` AC and `Nerveskitter` `+5` Init).
- [x] **Sheet Normalization & Tests:**
  - [x] Created `nerixina_test.txt`, `nerixina_classes_and_casting.test.ts`, and `nerixina_character.test.ts` (zero parse errors/warnings, CL 13, Focused Specialist slots, Save DCs, Abrupt Jaunt, Ranged Touch & Elvencraft Longbow, Saves, AC `18`, Skills) + added `nerixina_test.txt` to `architecture_push_boundaries.test.ts` 6-permutation proof.
  - [x] Updated Nerixina T&E GDoc (fixed Cyrillic `С`, `Special Abilities:`, `Amulet of Natural Armor +2`, appended `Prepared Spells:`, `Advancement:`, `Sheet Settings:`).

---

## Vector 2 — DM's View & Party Combat Roster

**Goal:** Provide a `?view=dm` (optional `&party=<name>`) dashboard for the DM to manage party combat, roll/track initiative for PCs and monsters in a unified roster, and edit monster HP live via Firebase RTDB.

- [ ] **Phase 1 — Core Types, Firebase Rules & Combat Roster Engine:** Extend `party_sync_types.ts`, update `database.rules.json` for `parties/$partyName/combat`, build pure `src/client/ts/dm/combat_roster.ts` + `dm_combat_roster.test.ts`.
- [ ] **Phase 2 — Server Endpoints & Multi-Entry Build:** Add `GetAllPartyNamesFromGDoc`, `GetPartyRosterFromGDoc`, `SyncPartySnapshotsFromGDoc`; route `?view=dm` in `gas_server.ts`; bundle `dm.html` alongside `main.html` in Vite/build.
- [ ] **Phase 3 — Player-Side Firebase Sync & Initiative Prompt:** Auto-PATCH player `Combatant` HP/name/initBonus on load & HP mutation; listen to `combat/initiativeRequest` and show an interactive "Roll Initiative!" modal (Rolz/local/manual).
- [ ] **Phase 4 — DM View UI (`dm.html`, `dm.css`, `dm_app.ts`):** Party Picker view, sorted Combat Roster (Name, HP, Initiative, active turn highlight, Round Counter, Prev/Next Turn), "Roll Initiative" broadcast + monster auto-roll, Add/Edit/Remove Monsters, Sync from Docs.
- [ ] **Phase 5 — Verification & Future Extensions:** Full Jest/lint/build verification; future "Grant Party XP" button wired to Vector 5.

---

## Vector 3 — D&D 3.5e Core Mechanics Follow-Up (`M1–M11`)

Detailed specifications live in [docs/dnd35_core_mechanics_roadmap.md](file:///c:/Users/Alex/OneDrive/Documents/code/Character%20Sheet%20Viewer/docs/dnd35_core_mechanics_roadmap.md).

- [x] **M1 — Melee & Ranged Touch Attack Bonuses** *(Completed)*
- [ ] **M2 — Structured Defense Properties:** Typed DR (`5/magic`, `10/silver`), structured `Record<EnergyType, ModifiableProperty>` resistances, Miss Chance `%` (`Blur`, `Displacement`, `Concealment`).
- [ ] **M3 — Arcane Spell Failure (ASF) & Caster Level Checks (`1d20 + CL`):** Armor/shield ASF + Mithral/Still/Deafened rules; rollable CL checks with *Spell Penetration* (`+2/+4`).
- [ ] **M4 — Uncanny Dodge (`retainsDexWhenFlatFooted`):** Rogue 4+, Barbarian 2+, Shadowdancer 2+.
- [ ] **M5 — Space & Natural Reach (`space`, `reach`):** Size-scaled space/reach + reach weapons (`Glaive`, `Longspear`, `Spiked Chain`).
- [ ] **M6 — One-Handed `[2H]` Grip Toggle & Thrown Weapon Mode** (`1.5× Str`, `2:1 Power Attack`, thrown range profiles).
- [ ] **M7 — Condition-Driven Action Economy Restrictions** (`Staggered`, `Nauseated`, `Stunned`, `Fatigued`, etc.).
- [ ] **M8 — Contextual Save & Situational AC Tooltips** (Dwarf/Elf/Halfling conditional saves, `Evasion`/`Mettle`, `Prone`, `Soft Cover`).
- [ ] **M9 — Additional Movement Modes & Run Multiplier** (Fly/Swim/Climb/Burrow speeds + `×3`/`×4`/`×5` Run).
- [ ] **M10 — Structured Active Senses** (`Darkvision`, `Low-Light Vision`, `See Invisibility`, `Blindsense`, `Scent`).
- [ ] **M11 — Dying Stabilization & Concentration DC Helper** (`-1 HP` / `10%` check on round tick, quick Concentration DC reference).
- [ ] **M12 — Familiars & Animal Companions:** General familiar/companion progression engine (scaling by class level or Arcane CL via `Obtain Familiar`: half master HP, master BAB, max base saves, Natural Armor/Int/SR milestones, toggleable "Familiar Within Arm's Reach" Alertness bonus, and companion statblock card) — followed by Nerixina's familiar **Brin** (Lemming, `+4` Listen/Spot when on board).

---

## Vector 4 — Full-Lifecycle Gold-Standard Test Suite

**Goal:** Prove end-to-end D&D 3.5 rule completeness by evolving minimal Level 1 sheets through Level 20 via real app mutations and verifying against authoritative D&D 3.5 Gold Standards.

- [x] **Stage 1 — Core 4 Classes (DMG Chapter 4, Lv 1 → 20):** Independent `phb35_oracle.ts`, `LifecycleRunner`, and full Lv 1 → 20 DMG Gold-Standard tests for **Fighter** (Table 4–16), **Rogue** (Table 4–20), **Cleric** (Table 4–14), and **Wizard** (Table 4–22). *(Completed)*
- [ ] **Stage 2 — Expanded Base Classes, Races & Multiclass/PrC Lifecycles:**
  - [ ] Remaining 7 PHB base classes (`Barbarian, Bard, Druid, Monk, Paladin, Ranger, Sorcerer`).
  - [ ] Tome of Battle classes (`Crusader, Swordsage, Warblade`).
  - [ ] Non-Human racial lifecycles (`Dwarf, Elf, Halfling`) + 2–3 real Multiclass / Prestige builds (e.g., `Monk/Cleric → Sacred Fist`, `Rogue/Beguiler → Unseen Seer`, `Swashbuckler/Fighter → Dervish`, `Horizon Tripper`).
- [ ] **Stage 3 — Opt-In Live GDoc E2E Smoke Test:** Manual `remote_tests` lifecycle smoke script for verifying live Google Docs adapter changes.

---

## Vector 5 — Character Progression (XP & Level-Up Engine)

- [x] **Phase 5A — `Advancement:` Section & XP Tracking:** Narrative UTF-8/Russian XP log, PHB Table 3-2 thresholds (`L × (L-1) × 500`), `UpdateXp`, dedicated **Advancement** UI tab. *(Completed)*
- [x] **Phase 5B — D&D 3.5 Level-Up Engine & Dialog UI:** `skillPointsPerLevel` & `bonusFeatLevels` on all 18 classes, `LevelUpCharacter` (retroactive Con HP, non-retroactive Int skills, class/cross-class costs & caps, standard + bonus feats, `Level N:` decision logging), Level-Up Dialog UI, automatic `Prepared Spells:` slot expansion on caster level-up. *(Completed)*
- [ ] **Phase 5C — Remaining Campaign-Play Polish:**
  - [ ] In-app **Add / Buy Item** & coin tracker (complementing `MoveInventoryItem` & `ConsumeItem`).
  - [ ] Sync `Prepared Spells:` slot lines when equipping/unequipping an Int/Wis enhancement item outside of a level-up.
  - [ ] Roll out real `Advancement:` sections to all live campaign sheets (currently on Thror + T&E sheets).

---

## Vector 6 — RTDB-First Cache, Async GDoc Sync & Build Pipeline *(Completed)*

- [x] Firebase RTDB read-through cache (`characters/$docId`, `pendingOps`, schema v2) & `database.rules.json` deployed automatically via `npm run deploy`.
- [x] Shared pure `line_mutations.ts` unifying `LocalAdapter` and RTDB hot layer.
- [x] Silent event-driven debounced `FlushPendingSync` (no "Save to Doc" button, no background polling triggers) + Refresh Data flush-before-read.
- [x] Persistence-agnostic `character_manipulation.ts`, batched `UserProperties` preferences, single-file Vite/GAS bundle, and ~10x `ExtractAndValidateSpell` speedup.

---

## Vector 7 — Historical / Completed Foundations *(Archived)*

Previously completed plans now fully reflected in the codebase and test suite:
- [docs/features_plan.txt](file:///c:/Users/Alex/OneDrive/Documents/code/Character%20Sheet%20Viewer/docs/features_plan.txt) — *Completed* (Feat of Strength, Bardic Knowledge, Remove All Statuses, Rolz integration, energy resistances).
- [docs/morty_gaps_analysis.md](file:///c:/Users/Alex/OneDrive/Documents/code/Character%20Sheet%20Viewer/docs/morty_gaps_analysis.md) & [docs/morty_implementation_plan.md](file:///c:/Users/Alex/OneDrive/Documents/code/Character%20Sheet%20Viewer/docs/morty_implementation_plan.md) — *Completed* (Beguiler/Unseen Seer, Elven Thinblade, Practiced Spellcaster, Quick/Shaky flaws, Whisperleaf Striders / Ring of Chameleon Power).
- Initial 7-phase D&D 3.5e engine, Offensive/Defensive Special Attacks, Dashboard Quick Actions card, and mobile responsive/swipe UX fixes.
