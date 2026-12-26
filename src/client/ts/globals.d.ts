declare const CHARACTER_PAYLOAD: string;
declare const HAS_ID: boolean;
declare const CHARACTER_ID: string;
declare const SCRIPT_URL: string;

interface Window {
  onCharacterRepresentation: (response: any) => void;
  addTooltip: (element: any, text: string) => void;
  UpdateValueAndTooltip: (element: any, property: any) => void;
  populateInventory: () => void;
  toggleCollapse: (listType: string) => void;
  toggleFilterDropdown: (listType: string) => void;
  moveInventoryItem: (listType: string, index: number) => void;
  usePotion: (index: number) => void;
  filterItems: (listType: string, filterType: string) => void;
  NewStatus: () => void;
  AddStatus: () => void;
  RemoveStatus: (element: any, statusName: string) => void;
  ClearAllStatuses: () => void;
  inflict: (effectName?: string, duration?: any) => void;
  showInflictModal: () => void;
  closeInflictModal: () => void;
  toggleAdditionalDamageTypes: () => void;
  submitInflictDamage: () => void;
  cure: (effectName: string) => void;
  refreshCharacterData: () => void;
  onTimePassed: () => void;
  onWeaponChange: () => void;
  onTwfToggle: (checkbox: HTMLInputElement) => void;
  onSpecialAttackChange: () => void;
  toggleFavoriteSpecialAttack: () => void;
  onQuickActionAddSelected: (selectEl: HTMLSelectElement) => void;
  triggerQuickAction: (index: number, buttonEl: HTMLElement) => void;
  removeQuickActionAt: (index: number) => void;
  toggleQuickActionPin: (kind: 'action' | 'spell', primary: string, secondary?: string, level?: string) => void;
  showPartyModal: () => void;
  closePartyModal: () => void;
  toggleActionSlot: (slot: 'standard' | 'move' | 'swift' | '5-foot-step') => void;
  resetRoundActions: () => void;

  triggerOffTurnImmediate: () => void;
  startCombatMode: () => void;
  endCombatMode: () => void;
  toggleCombatMode: () => void;
  onCurrentInitClick: () => void;
  rollAllFullAttacks: () => void;
  PrepareSpellsUI: () => void;
  selectActionCategoryTab: (category: string) => void;
  showManeuverPopup: (targetElement: HTMLElement, maneuverName: string, maneuverType?: string) => void;
  hideManeuverPopup: () => void;
  useManeuver: (maneuverName: string, maneuverType?: string) => void;
  toggleReadyManeuver: (maneuverName: string) => void;
  recoverManeuvers: () => void;
  selectSpontaneousLevelTab: (className: string, level: string) => void;
  setSpellLayoutMode: (mode: 'tabs' | 'list') => void;
  hideSpellPopup: () => void;
  prepareSpell: (casterClassName: string, spellLevel: string, slotIndex: number, spellName: string) => void;
  castSpell: (casterClassName: string, spellLevel: string, slotIndex: number) => void;
  showSection: (sectionId: string) => void;
  loadCharacterData: () => void;
  showError: (message: string) => void;
  startPartyStatusListener: (characterRep: any) => void;
  stopPartyStatusListener: () => void;
  showPartyNotification: (message: string, isError?: boolean) => void;
}

declare module '*.css' {
  const content: string;
  export default content;
}

declare module '*.html' {
  const content: string;
  export default content;
}
