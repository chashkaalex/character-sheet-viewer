// Styles
import '../style/stylesheet.css';
import '../style/landing_styles.css';

// Scripts
import * as Landing from './landing_script';
import * as SectionNav from './section_navigation_script';
import * as Character from './character_script';
import * as Dashboard from './dashboard_script';
import * as Spells from './spells_script';
import * as PartySync from './party_sync_listener';

// Global Registry for Google Apps Script compatibility
// This exposes functions to the global 'window' object so they can be called from HTML event handlers
const globalRegistry: Record<string, any> = {
    // Landing
    loadCharacterData: Landing.loadCharacterData,
    showError: Landing.showError,

    // Section Navigation
    showSection: SectionNav.showSection,

    // Character
    onCharacterRepresentation: Character.onCharacterRepresentation,
    checkAppVersion: Character.checkAppVersion,

    addTooltip: Character.addTooltip,
    UpdateValueAndTooltip: Character.UpdateValueAndTooltip,
    populateInventory: Character.populateInventory,
    toggleCollapse: Character.toggleCollapse,
    toggleFilterDropdown: Character.toggleFilterDropdown,
    moveInventoryItem: Character.moveInventoryItem,
    usePotion: Character.usePotion,
    filterItems: Character.filterItems,
    submitAdvancementXp: Character.submitAdvancementXp,
    openLevelUpDialog: Character.openLevelUpDialog,
    closeLevelUpDialog: Character.closeLevelUpDialog,
    onLevelUpClassChange: Character.onLevelUpClassChange,
    onLevelUpAbilitySelect: Character.onLevelUpAbilitySelect,
    onLevelUpHpRollChange: Character.onLevelUpHpRollChange,
    onLevelUpRollHitDie: Character.onLevelUpRollHitDie,
    onLevelUpSkillDelta: Character.onLevelUpSkillDelta,
    onLevelUpAddSkill: Character.onLevelUpAddSkill,
    onLevelUpAddFeat: Character.onLevelUpAddFeat,
    onLevelUpRemoveFeat: Character.onLevelUpRemoveFeat,
    onLevelUpFeatInput: Character.onLevelUpFeatInput,
    onLevelUpOptionalChange: Character.onLevelUpOptionalChange,
    submitLevelUp: Character.submitLevelUp,

    // Dashboard
    NewStatus: Dashboard.NewStatus,
    AddStatus: Dashboard.AddStatus,
    RemoveStatus: Dashboard.RemoveStatus,
    ClearAllStatuses: Dashboard.ClearAllStatuses,
    onConditionPresetSelected: Dashboard.onConditionPresetSelected,
    onTacticalPresetSelected: Dashboard.onTacticalPresetSelected,
    inflict: Dashboard.inflict,
    showInflictModal: Dashboard.showInflictModal,
    closeInflictModal: Dashboard.closeInflictModal,
    toggleAdditionalDamageTypes: Dashboard.toggleAdditionalDamageTypes,
    submitInflictDamage: Dashboard.submitInflictDamage,
    cure: Dashboard.cure,
    refreshCharacterData: Dashboard.refreshCharacterData,
    onTimePassed: Dashboard.onTimePassed,
    onLongRest: Dashboard.onLongRest,
    onWeaponChange: Dashboard.onWeaponChange,
    onOffHandChange: Dashboard.onOffHandChange,
    onFullAttackToggle: Dashboard.onFullAttackToggle,
    onSneakAttackToggle: Dashboard.onSneakAttackToggle,
    onTwfToggle: Dashboard.onTwfToggle,
    onSpecialAttackChange: Dashboard.onSpecialAttackChange,
    toggleFavoriteSpecialAttack: Dashboard.toggleFavoriteSpecialAttack,
    onQuickActionAddSelected: Dashboard.onQuickActionAddSelected,
    triggerQuickAction: Dashboard.triggerQuickAction,
    removeQuickActionAt: Dashboard.removeQuickActionAt,
    toggleQuickActionPin: Dashboard.toggleQuickActionPin,
    showPartyModal: Dashboard.showPartyModal,
    closePartyModal: Dashboard.closePartyModal,
    toggleActionSlot: Dashboard.toggleActionSlotHandler,
    resetRoundActions: Dashboard.resetRoundActions,

    triggerOffTurnImmediate: Dashboard.triggerOffTurnImmediateHandler,
    startCombatMode: Dashboard.startCombatMode,
    endCombatMode: Dashboard.endCombatMode,
    toggleCombatMode: Dashboard.toggleCombatMode,
    onCurrentInitClick: Dashboard.onCurrentInitClick,
    rollAllFullAttacks: Dashboard.rollAllFullAttacks,

    // Actions & Spells
    PrepareSpellsUI: Spells.PrepareSpellsUI,
    hideSpellPopup: Spells.hideSpellPopup,
    prepareSpell: Spells.prepareSpell,
    castSpell: Spells.castSpell,
    replenishClassSpellSlots: Spells.replenishClassSpellSlots,
    useAction: Spells.useAction,
    showManeuverPopup: Spells.showManeuverPopup,
    hideManeuverPopup: Spells.hideManeuverPopup,
    useManeuver: Spells.useManeuver,
    toggleReadyManeuver: Spells.toggleReadyManeuver,
    recoverManeuvers: Spells.recoverManeuvers,
    selectActionCategoryTab: Spells.selectActionCategoryTab,
    selectSpontaneousLevelTab: Spells.selectSpontaneousLevelTab,
    setSpellLayoutMode: Spells.setSpellLayoutMode,
    hideMovePopup: Spells.hideMovePopup,
    moveAction: Spells.moveAction,
    hideNumberActionPopup: Spells.hideNumberActionPopup,
    useNumberAction: Spells.useNumberAction,

    // Party Sync
    startPartyStatusListener: PartySync.startPartyStatusListener,
    stopPartyStatusListener: PartySync.stopPartyStatusListener,
    showPartyNotification: PartySync.showPartyNotification
};

// Map each function to the window object
Object.entries(globalRegistry).forEach(([name, func]) => {
    (window as any)[name] = func;
});

console.log('Client-side global registry initialized.');
