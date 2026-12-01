import * as fs from 'fs';
import * as path from 'path';

describe('Dashboard Collapsed AC and Saves Cards', () => {
  test('main.html renders AC and SAVES as two ability-card-style summary cards with all 6 value IDs', () => {
    const mainHtmlPath = path.resolve(__dirname, '../../client/html/main.html');
    const html = fs.readFileSync(mainHtmlPath, 'utf-8');

    const savesGridMatch = html.match(/<div class="saves-grid">([\s\S]*?)<\/div>\s*<div class="combat-grid">/);
    expect(savesGridMatch).not.toBeNull();
    const savesGridHtml = savesGridMatch![1];

    const summaryCards = savesGridHtml.match(/class="ability-card dashboard-summary-card"/g) || [];
    expect(summaryCards).toHaveLength(2);

    expect(savesGridHtml).toContain('>AC<');
    expect(savesGridHtml).toContain('>SAVES<');

    ['acValue', 'touchAcValue', 'flatFootedAcValue', 'fortBonus', 'refBonus', 'willBonus'].forEach(id => {
      expect(savesGridHtml).toContain(`id="${id}"`);
    });

    const combatGridMatch = html.match(/<div class="combat-grid">([\s\S]*?)<\/div>\s*<div class="weapon-section">/);
    expect(combatGridMatch).not.toBeNull();
    const combatGridHtml = combatGridMatch![1];

    const combatCards = combatGridHtml.match(/class="ability-card dashboard-summary-card"/g) || [];
    expect(combatCards).toHaveLength(3);
    expect(combatGridHtml).toContain('>SPEED<');
    expect(combatGridHtml).toContain('>LOAD<');
    expect(combatGridHtml).toContain('>INITIATIVE<');
    expect(combatGridHtml).toContain('>Bonus<');
    expect(combatGridHtml).toContain('>Current<');

    ['speedValue', 'loadValue', 'initBonusSign', 'initBonus', 'currentInit'].forEach(id => {
      expect(combatGridHtml).toContain(`id="${id}"`);
    });
  });
});
