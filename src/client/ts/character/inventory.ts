import { characterRep } from '../state';
import { onCharacterRepresentation } from '../character_script';

/**
 * Populates the inventory lists with parsed items from character data
 */
export function populateInventory() {
  // Clear existing items and populate both lists
  const battleGearList = document.getElementById('battleGearList');
  const possessionsList = document.getElementById('possessionsList');

  populateInventoryList(battleGearList, characterRep.battleGear, 'battleGear');
  populateInventoryList(possessionsList, characterRep.possessions, 'possessions');
  populateBodySlots(characterRep.battleGear);
  renderInventoryWeightSummaries(characterRep);

  // Render filter dropdowns and update filter button appearances based on current filters
  renderFilterDropdown('battleGear');
  renderFilterDropdown('possessions');
  updateFilterButtonAppearance('battleGear', currentFilters.battleGear);
  updateFilterButtonAppearance('possessions', currentFilters.possessions);

  // Reinitialize inventory click handlers
  initializeInventory();
}

/**
 * Populates a single inventory list with items from character data
 */
export function populateInventoryList(element, items, listType) {
  element.innerHTML = '';

  if (items && items.length > 0) {
    // Filter items based on current filter
    const filteredItems = filterItemsByType(items, currentFilters[listType]);

    filteredItems.forEach((item, index) => {
      const itemElement = createInventoryItem(item, index, listType);
      element.appendChild(itemElement);
    });
  } else {
    // Add placeholder if no items
    const placeholder = document.createElement('div');
    placeholder.className = 'inventory-item';
    const placeholderText = listType === 'battleGear' ? 'No battle gear found' : 'No possessions found';
    placeholder.innerHTML = `<span style="color: #666; font-style: italic;">${placeholderText}</span>`;
    element.appendChild(placeholder);
  }
}

/**
 * Filters items based on either a legacy filter string or a set of selected leaf categories.
 */
export function filterItemsByType(items: any[], filterSelection: string | Set<InventoryLeafFilter>) {
  if (!Array.isArray(items)) return [];

  if (typeof filterSelection === 'string') {
    if (filterSelection === 'all') {
      return items;
    }
    if (filterSelection === 'equipment') {
      return items.filter(item => item.bodySlot !== null && item.bodySlot !== undefined);
    }
    const group = INVENTORY_FILTER_GROUPS.find(g => g.id === filterSelection);
    if (group) {
      return filterItemsByType(items, new Set(group.children.map(c => c.id)));
    }
    return filterItemsByType(items, new Set([filterSelection as InventoryLeafFilter]));
  }

  if (filterSelection.size === ALL_LEAF_FILTERS.length) {
    return items;
  }
  if (filterSelection.size === 0) {
    return [];
  }

  return items.filter(item => {
    if (filterSelection.has('potions') && item.isPotion === true) return true;
    if (filterSelection.has('scrolls') && item.isScroll === true) return true;
    if (filterSelection.has('shields') && item.isShield === true) return true;
    if (filterSelection.has('weapons') && item.isWeapon === true && item.isShield !== true) return true;
    if (item.bodySlot && filterSelection.has(`slot:${item.bodySlot}` as InventoryLeafFilter)) return true;
    if (
      filterSelection.has('other') &&
      item.isPotion !== true &&
      item.isScroll !== true &&
      item.isWeapon !== true &&
      item.isShield !== true &&
      (item.bodySlot === null || item.bodySlot === undefined)
    ) {
      return true;
    }
    return false;
  });
}

/**
 * Creates an inventory item element with the format Name x Amount
 */
export function createInventoryItem(item, index, listType) {
  const itemElement = document.createElement('div');
  itemElement.className = 'inventory-item';
  itemElement.dataset.item = `${listType}_${index}`;

  // Format as Name x Amount with amount aligned to the right
  // Include material if it exists: ${material} ${name}
  let nameText = item.material && !item.name.includes(item.material) ? `${item.material} ${item.name}` : item.name;

  // Add symbols for different item types
  if (item.isPotion) {
    nameText = `🧪 ${nameText}`;
  } else if (item.isScroll) {
    nameText = `📜 ${nameText}`;
  } else if (item.isWeapon) {
    nameText = `⚔ ${nameText}`;
  } else if (item.bodySlot !== null && item.bodySlot !== undefined) {
    nameText = `𐂫 ${nameText}`;
  }

  const amountText = item.amount > 1 ? `x ${item.amount}` : '';
  const totalItemWeight = Number(((Number(item.weight) || 0) * (Number(item.amount) || 1)).toFixed(2));
  const weightLabel = item.isWeightKnown === false ? '? lb' : `${totalItemWeight} lb`;

  const actionIcon = listType === 'battleGear' ? '🎒' : '⚔';
  const actionTitle = listType === 'battleGear' ? 'Move to Possessions' : 'Move to Battle Gear';

  let buttonsHtml = `<button class="inventory-item-action" onclick="event.stopPropagation(); moveInventoryItem('${listType}', ${index})" title="${actionTitle}">${actionIcon}</button>`;

  if (listType === 'battleGear' && item.isPotion) {
    buttonsHtml += `<button class="inventory-item-action" onclick="event.stopPropagation(); usePotion(${index})" title="Drink Potion">🧪</button>`;
  }

  itemElement.innerHTML = `
    <label>${nameText}</label>
    <span style="text-align: right; margin-left: auto;">${amountText} <span class="inventory-item-weight" style="color: #888; font-size: 0.85em;">(${weightLabel})</span></span>
    ${buttonsHtml}
  `;

  return itemElement;
}

export function renderInventoryWeightSummaries(rep: any = characterRep): {
  battleGearHtml: string;
  possessionsHtml: string;
} {
  const enc = rep?.encumbrance;
  const battleGearItems = Array.isArray(rep?.battleGear) ? rep.battleGear : [];
  const possessionsItems = Array.isArray(rep?.possessions) ? rep.possessions : [];

  const battleWeight = enc
    ? enc.totalWeight
    : Number(
      battleGearItems.reduce((sum: number, i: any) => sum + (Number(i.weight) || 0) * (Number(i.amount) || 1), 0).toFixed(2)
    );
  const possessionsWeight = Number(
    possessionsItems.reduce((sum: number, i: any) => sum + (Number(i.weight) || 0) * (Number(i.amount) || 1), 0).toFixed(2)
  );

  let battleGearHtml = `(${battleWeight} lb)`;
  if (enc) {
    const loadColors: Record<string, string> = {
      Light: '#28a745',
      Medium: '#d39e00',
      Heavy: '#fd7e14',
      Overloaded: '#dc3545'
    };
    const color = loadColors[enc.loadCategory] || '#666';
    const prefix = enc.loadCategory === 'Overloaded' ? '⚠️ ' : '';
    const title = `Light ≤ ${enc.lightLoadMax} lb | Medium ≤ ${enc.mediumLoadMax} lb | Heavy ≤ ${enc.heavyLoadMax} lb`;
    battleGearHtml = `<span style="font-size: 0.9em; font-weight: normal; margin-left: 6px;" title="${title}">${battleWeight} / ${enc.heavyLoadMax} lb <strong style="color: ${color};">[${prefix}${enc.loadCategory}]</strong></span>`;
  }

  const possessionsHtml = `<span style="font-size: 0.9em; font-weight: normal; margin-left: 6px; color: #666;">(${possessionsWeight} lb)</span>`;

  if (typeof document !== 'undefined' && typeof document.getElementById === 'function') {
    const bgSummaryEl = document.getElementById('battleGearWeightSummary');
    if (bgSummaryEl) bgSummaryEl.innerHTML = battleGearHtml;
    const posSummaryEl = document.getElementById('possessionsWeightSummary');
    if (posSummaryEl) posSummaryEl.innerHTML = possessionsHtml;
  }

  return { battleGearHtml, possessionsHtml };
}

// Inventory management functions
export function initializeInventory() {
  // Inventory selection/movement is removed.
}

/**
 * Collapses or expands an inventory section
 */
export function toggleCollapse(listType: string) {
  const section = document.getElementById(`${listType}Section`);
  const btn = document.getElementById(`${listType}CollapseBtn`);
  if (!section || !btn) return;

  const isCollapsed = section.classList.toggle('collapsed');
  btn.textContent = isCollapsed ? '▼' : '▲';
}

export const SLOT_ICONS: Record<string, string> = {
  'Head': '🪖',
  'Eyes': '👓',
  'Neck': '📿',
  'Torso': '👕',
  'Body': '👘',
  'Shoulders': '🧣',
  'Arms': '🦾',
  'Hands': '🧤',
  'Fingers': '💍',
  'Waist': '🎗',
  'Feet': '🥾',
  'Holy Symbol': '⛪'
};

export type InventoryListType = 'battleGear' | 'possessions';
export type InventorySlotFilter =
  | 'slot:Head'
  | 'slot:Eyes'
  | 'slot:Neck'
  | 'slot:Torso'
  | 'slot:Body'
  | 'slot:Shoulders'
  | 'slot:Arms'
  | 'slot:Hands'
  | 'slot:Fingers'
  | 'slot:Waist'
  | 'slot:Feet'
  | 'slot:Holy Symbol';
export type InventoryLeafFilter =
  | 'weapons'
  | 'shields'
  | InventorySlotFilter
  | 'other'
  | 'potions'
  | 'scrolls';
export type InventoryGroupFilter = 'wearables' | 'consumables';

export const INVENTORY_FILTER_GROUPS: Array<{
  id: InventoryGroupFilter;
  label: string;
  icon: string;
  children: Array<{ id: InventoryLeafFilter; label: string; icon: string }>;
}> = [
  {
    id: 'wearables',
    label: 'Wearables',
    icon: '🧥',
    children: [
      { id: 'weapons', label: 'Weapons', icon: '⚔' },
      { id: 'shields', label: 'Shields', icon: '🛡️' },
      ...Object.entries(SLOT_ICONS).map(([slotName, icon]) => ({
        id: `slot:${slotName}` as InventorySlotFilter,
        label: slotName,
        icon
      })),
      { id: 'other', label: 'Other', icon: '🎒' }
    ]
  },
  {
    id: 'consumables',
    label: 'Consumables',
    icon: '⚗️',
    children: [
      { id: 'potions', label: 'Potions', icon: '🧪' },
      { id: 'scrolls', label: 'Scrolls', icon: '📜' }
    ]
  }
];

const ALL_LEAF_FILTERS: InventoryLeafFilter[] = INVENTORY_FILTER_GROUPS.flatMap(g => g.children.map(c => c.id));
const LEAF_ICON_MAP: Record<string, string> = Object.fromEntries(
  INVENTORY_FILTER_GROUPS.flatMap(g => g.children.map(c => [c.id, c.icon]))
);

// Filter functionality
const currentFilters: Record<InventoryListType, Set<InventoryLeafFilter>> = {
  battleGear: new Set<InventoryLeafFilter>(ALL_LEAF_FILTERS),
  possessions: new Set<InventoryLeafFilter>(ALL_LEAF_FILTERS)
};

const collapsedFilterGroups: Record<InventoryListType, Record<InventoryGroupFilter, boolean>> = {
  battleGear: { wearables: true, consumables: true },
  possessions: { wearables: true, consumables: true }
};

function applyCurrentFilter(listType: InventoryListType) {
  updateFilterButtonAppearance(listType, currentFilters[listType]);
  renderFilterDropdown(listType);

  const listEl = document.getElementById(listType + 'List');
  if (listEl && characterRep) {
    populateInventoryList(listEl, characterRep[listType], listType);
  }
}

export function renderFilterDropdown(listType: InventoryListType) {
  const dropdown = document.getElementById(listType + 'Filter');
  if (!dropdown) return;

  const selected = currentFilters[listType];
  const allChecked = selected.size === ALL_LEAF_FILTERS.length;
  const allIndeterminate = selected.size > 0 && !allChecked;

  dropdown.innerHTML = '';

  // "All" row
  const allRow = document.createElement('div');
  allRow.className = 'filter-row';
  const allLabel = document.createElement('label');
  allLabel.className = 'filter-label filter-group-label';
  const allCheckbox = document.createElement('input');
  allCheckbox.type = 'checkbox';
  allCheckbox.checked = allChecked;
  allCheckbox.indeterminate = allIndeterminate;
  allCheckbox.onchange = () => {
    if (allChecked) {
      currentFilters[listType].clear();
    } else {
      ALL_LEAF_FILTERS.forEach(id => currentFilters[listType].add(id));
    }
    applyCurrentFilter(listType);
  };
  allLabel.appendChild(allCheckbox);
  allLabel.appendChild(document.createTextNode(' 📦 All'));
  allRow.appendChild(allLabel);
  dropdown.appendChild(allRow);

  const divider = document.createElement('div');
  divider.className = 'filter-divider';
  dropdown.appendChild(divider);

  // Collapsible category groups
  INVENTORY_FILTER_GROUPS.forEach(group => {
    const childIds = group.children.map(c => c.id);
    const checkedCount = childIds.filter(id => selected.has(id)).length;
    const groupChecked = checkedCount === childIds.length;
    const groupIndeterminate = checkedCount > 0 && !groupChecked;
    const isCollapsed = collapsedFilterGroups[listType][group.id];

    const groupRow = document.createElement('div');
    groupRow.className = 'filter-row';

    const collapseBtn = document.createElement('button');
    collapseBtn.type = 'button';
    collapseBtn.className = 'filter-collapse-btn';
    collapseBtn.textContent = isCollapsed ? '▸' : '▾';
    collapseBtn.title = isCollapsed ? `Expand ${group.label}` : `Collapse ${group.label}`;
    collapseBtn.onclick = (e: Event) => {
      e.stopPropagation();
      collapsedFilterGroups[listType][group.id] = !isCollapsed;
      renderFilterDropdown(listType);
    };

    const groupLabel = document.createElement('label');
    groupLabel.className = 'filter-label filter-group-label';
    const groupCheckbox = document.createElement('input');
    groupCheckbox.type = 'checkbox';
    groupCheckbox.checked = groupChecked;
    groupCheckbox.indeterminate = groupIndeterminate;
    groupCheckbox.onchange = () => {
      if (groupChecked) {
        childIds.forEach(id => currentFilters[listType].delete(id));
      } else {
        childIds.forEach(id => currentFilters[listType].add(id));
      }
      applyCurrentFilter(listType);
    };

    groupLabel.appendChild(groupCheckbox);
    groupLabel.appendChild(document.createTextNode(` ${group.icon} ${group.label}`));

    groupRow.appendChild(collapseBtn);
    groupRow.appendChild(groupLabel);
    dropdown.appendChild(groupRow);

    if (!isCollapsed) {
      group.children.forEach(child => {
        const subRow = document.createElement('div');
        subRow.className = 'filter-row filter-sub-row';

        const subLabel = document.createElement('label');
        subLabel.className = 'filter-label';
        const subCheckbox = document.createElement('input');
        subCheckbox.type = 'checkbox';
        subCheckbox.checked = selected.has(child.id);
        subCheckbox.onchange = () => {
          if (selected.has(child.id)) {
            selected.delete(child.id);
          } else {
            selected.add(child.id);
          }
          applyCurrentFilter(listType);
        };

        subLabel.appendChild(subCheckbox);
        subLabel.appendChild(document.createTextNode(` ${child.icon} ${child.label}`));
        subRow.appendChild(subLabel);
        dropdown.appendChild(subRow);
      });
    }
  });
}

export function toggleFilterDropdown(listType: InventoryListType) {
  const dropdown = document.getElementById(listType + 'Filter');
  if (!dropdown) return;
  const isShowing = dropdown.classList.contains('show');

  // Close all other dropdowns
  document.querySelectorAll('.filter-dropdown').forEach(dd => {
    dd.classList.remove('show');
  });

  // Toggle current dropdown
  if (!isShowing) {
    renderFilterDropdown(listType);
    dropdown.classList.add('show');
  }
}

export function filterItems(listType: InventoryListType, filterType: string) {
  if (filterType === 'all') {
    currentFilters[listType] = new Set(ALL_LEAF_FILTERS);
  } else {
    const group = INVENTORY_FILTER_GROUPS.find(g => g.id === filterType);
    if (group) {
      currentFilters[listType] = new Set(group.children.map(c => c.id));
    } else {
      currentFilters[listType] = new Set([filterType as InventoryLeafFilter]);
    }
  }

  document.getElementById(listType + 'Filter')?.classList.remove('show');
  applyCurrentFilter(listType);
}

export function updateFilterButtonAppearance(listType: InventoryListType, filterSelection: string | Set<InventoryLeafFilter>) {
  const filterButton = document.getElementById(`${listType}FilterBtn`);
  if (!filterButton) return;

  const filterIcons: Record<string, string> = {
    all: '🔽',
    wearables: '🧥',
    consumables: '⚗️',
    equipment: '𐂫',
    ...LEAF_ICON_MAP
  };

  if (typeof filterSelection === 'string') {
    filterButton.textContent = filterIcons[filterSelection] || '🔽';
    return;
  }

  if (filterSelection.size === ALL_LEAF_FILTERS.length) {
    filterButton.textContent = '🔽';
    return;
  }

  if (filterSelection.size === 1) {
    const [only] = Array.from(filterSelection);
    filterButton.textContent = filterIcons[only] || '🔍';
    return;
  }

  const matchedGroup = INVENTORY_FILTER_GROUPS.find(
    g => g.children.length === filterSelection.size && g.children.every(c => filterSelection.has(c.id))
  );
  filterButton.textContent = matchedGroup ? matchedGroup.icon : '🔍';
}

// Close dropdowns when clicking outside
if (typeof document !== 'undefined') {
  document.addEventListener('click', function (event) {
    const target = event.target as HTMLElement;
    if (target && !target.closest('.inventory-header')) {
      document.querySelectorAll('.filter-dropdown').forEach(dd => {
        dd.classList.remove('show');
      });
    }
  });

  // Initialize inventory when the page loads
  document.addEventListener('DOMContentLoaded', function () {
    initializeInventory();
  });
}

/**
 * Populates the equipped slots visual depiction based on Battle Gear items
 */
export function populateBodySlots(battleGear) {
  const slotsListElement = document.getElementById('slotsList');
  if (!slotsListElement) return;
  slotsListElement.innerHTML = '';

  const OFFICIAL_SLOTS = [
    { name: 'Head', possibleAmount: 1 },
    { name: 'Eyes', possibleAmount: 1 },
    { name: 'Neck', possibleAmount: 1 },
    { name: 'Torso', possibleAmount: 1 },
    { name: 'Body', possibleAmount: 1 },
    { name: 'Shoulders', possibleAmount: 1 },
    { name: 'Arms', possibleAmount: 1 },
    { name: 'Hands', possibleAmount: 1 },
    { name: 'Fingers', possibleAmount: 2 },
    { name: 'Waist', possibleAmount: 1 },
    { name: 'Feet', possibleAmount: 1 },
    { name: 'Holy Symbol', possibleAmount: 1 }
  ];

  const assignedItems = new Set();

  OFFICIAL_SLOTS.forEach(slot => {
    // Find matching items in battleGear that haven't been assigned yet
    const matchingItems = (battleGear || []).filter(item =>
      item.bodySlot === slot.name && !assignedItems.has(item)
    );

    for (let i = 0; i < slot.possibleAmount; i++) {
      const item = matchingItems[i];
      const slotItemDiv = document.createElement('div');

      const displayName = slot.possibleAmount > 1 ? `${slot.name} ${i + 1}` : slot.name;
      const icon = SLOT_ICONS[slot.name] || '📦';

      if (item) {
        assignedItems.add(item);
        slotItemDiv.className = 'slot-item occupied';

        const itemNameText = item.material && !item.name.includes(item.material) ? `${item.material} ${item.name}` : item.name;

        slotItemDiv.innerHTML = `
          <span class="slot-icon">${icon}</span>
          <span class="slot-name">${displayName}</span>
          <span class="slot-item-name" title="${itemNameText}">${itemNameText}</span>
        `;
      } else {
        slotItemDiv.className = 'slot-item vacant';
        slotItemDiv.innerHTML = `
          <span class="slot-icon">${icon}</span>
          <span class="slot-name">${displayName}</span>
          <span class="slot-status">Vacant</span>
        `;
      }

      slotsListElement.appendChild(slotItemDiv);
    }
  });
}

/**
 * Invokes server-side MoveInventoryItem mutation
 */
export function moveInventoryItem(listType: string, index: number) {
  const items = listType === 'battleGear' ? characterRep.battleGear : characterRep.possessions;
  const item = items[index];
  if (!item) return;

  const fromSection = listType === 'battleGear' ? 'Battle Gear' : 'Possessions';
  const toSection = listType === 'battleGear' ? 'Possessions' : 'Battle Gear';

  console.log(`Moving item '${item.name}' from ${fromSection} to ${toSection}`);

  google.script.run
    .withSuccessHandler(onCharacterRepresentation)
    .withFailureHandler(function (error) {
      console.error('Error calling MoveInventoryItem:', error);
      alert('Error moving item: ' + error.message);
    })
    .MoveInventoryItem(characterRep.docId, item.name, fromSection, toSection);
}

/**
 * Invokes server-side UsePotion mutation
 */
export function usePotion(index: number) {
  const item = characterRep.battleGear[index];
  if (!item) return;

  if (!confirm(`Are you sure you want to drink ${item.name}?`)) {
    return;
  }

  console.log(`Drinking potion: ${item.name}`);

  google.script.run
    .withSuccessHandler(onCharacterRepresentation)
    .withFailureHandler(function (error) {
      console.error('Error calling UsePotion:', error);
      alert('Error drinking potion: ' + error.message);
    })
    .UsePotion(characterRep.docId, item.name);
}

