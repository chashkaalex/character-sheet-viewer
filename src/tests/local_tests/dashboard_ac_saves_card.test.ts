import * as fs from 'fs';
import * as path from 'path';

describe('Dashboard Collapsed AC, Saves, Initiative, Speed, Load, and AoO Cards', () => {
  test('main.html renders AC/SAVES/INITIATIVE in saves-grid, SPEED/LOAD/AOO in combat-grid, and stacked Special Attack card', () => {
    const mainHtmlPath = path.resolve(__dirname, '../../client/html/main.html');
    const html = fs.readFileSync(mainHtmlPath, 'utf-8');

    const savesGridMatch = html.match(/<div class="saves-grid">([\s\S]*?)<\/div>\s*<div class="combat-grid">/);
    expect(savesGridMatch).not.toBeNull();
    const savesGridHtml = savesGridMatch![1];

    const summaryCards = savesGridHtml.match(/class="ability-card dashboard-summary-card"/g) || [];
    expect(summaryCards).toHaveLength(3);

    expect(savesGridHtml).toContain('>AC<');
    expect(savesGridHtml).toContain('>SAVES<');
    expect(savesGridHtml).toContain('>INITIATIVE<');
    expect(savesGridHtml).toContain('>Bonus<');
    expect(savesGridHtml).toContain('>Current<');

    ['acValue', 'touchAcValue', 'flatFootedAcValue', 'fortBonus', 'refBonus', 'willBonus', 'initBonusSign', 'initBonus', 'currentInit'].forEach(id => {
      expect(savesGridHtml).toContain(`id="${id}"`);
    });

    const combatGridMatch = html.match(/<div class="combat-grid">([\s\S]*?)<\/div>\s*<div class="weapon-section">/);
    expect(combatGridMatch).not.toBeNull();
    const combatGridHtml = combatGridMatch![1];

    const combatCards = combatGridHtml.match(/class="ability-card dashboard-summary-card"/g) || [];
    expect(combatCards).toHaveLength(3);
    expect(combatGridHtml).toContain('>SPEED<');
    expect(combatGridHtml).toContain('>LOAD<');
    expect(combatGridHtml).toContain('>AOO<');

    ['speedValue', 'loadValue', 'attacksOfOpportunity'].forEach(id => {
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
});
