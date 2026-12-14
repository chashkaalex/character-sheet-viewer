import * as fs from 'fs';
import * as path from 'path';

describe('Dashboard Collapsed AC, Saves, Initiative, Speed, Load, and AoO Cards', () => {
  test('main.html renders AC/SPEED/LOAD in saves-grid, INITIATIVE/SAVES/AoO in combat-grid, and stacked Special Attack card', () => {
    const mainHtmlPath = path.resolve(__dirname, '../../client/html/main.html');
    const html = fs.readFileSync(mainHtmlPath, 'utf-8');

    const savesGridMatch = html.match(/<div class="saves-grid">([\s\S]*?)<\/div>\s*<div class="combat-grid">/);
    expect(savesGridMatch).not.toBeNull();
    const savesGridHtml = savesGridMatch![1];

    const summaryCards = savesGridHtml.match(/class="ability-card dashboard-summary-card"/g) || [];
    expect(summaryCards).toHaveLength(3);

    expect(savesGridHtml).toContain('>AC<');
    expect(savesGridHtml).toContain('>SPEED<');
    expect(savesGridHtml).toContain('>LOAD<');

    ['acValue', 'touchAcValue', 'flatFootedAcValue', 'speedValue', 'loadValue'].forEach(id => {
      expect(savesGridHtml).toContain(`id="${id}"`);
    });

    const combatGridMatch = html.match(/<div class="combat-grid">([\s\S]*?)<\/div>\s*<div class="weapon-section">/);
    expect(combatGridMatch).not.toBeNull();
    const combatGridHtml = combatGridMatch![1];

    const combatCards = combatGridHtml.match(/class="ability-card dashboard-summary-card"/g) || [];
    expect(combatCards).toHaveLength(3);
    expect(combatGridHtml).toContain('>INITIATIVE<');
    expect(combatGridHtml).toContain('>SAVES<');
    expect(combatGridHtml).toContain('>AoO<');
    expect(combatGridHtml).toContain('>Bonus<');
    expect(combatGridHtml).toContain('>Current<');

    ['initBonusSign', 'initBonus', 'currentInit', 'fortBonus', 'refBonus', 'willBonus', 'attacksOfOpportunity'].forEach(id => {
      expect(combatGridHtml).toContain(`id="${id}"`);
    });

    const specialAttackMatch = html.match(/<div class="special-attack-section">([\s\S]*?)<\/div>\s*<\/div>\s*<\/div>\s*<\/div>\s*<div class="dashboard-controls-area">/);
    expect(specialAttackMatch).not.toBeNull();
    const specialHtml = specialAttackMatch![1];
    expect(specialHtml).toContain('>SPECIAL ATTACK<');
    expect(specialHtml).toContain('>BONUS<');
    expect(specialHtml).toContain('id="specialAttackSelect"');
    expect(specialHtml).toContain('id="specialAttackBonus"');
  });

  test('dashboard.css lays out both saves-grid and combat-grid as 3-column rows on wide screens', () => {
    const dashboardCssPath = path.resolve(__dirname, '../../client/style/dashboard.css');
    const css = fs.readFileSync(dashboardCssPath, 'utf-8');
    expect(css).toMatch(/\.saves-grid,\s*\.combat-grid\s*\{[^}]*grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/);
  });
});
