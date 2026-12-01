import * as fs from 'fs';
import * as path from 'path';

describe('Dashboard Collapsed AC and Saves Cards', () => {
  test('main.html renders Armor Class and Saving Throws as two skill-card-style summary cards with all 6 value IDs', () => {
    const mainHtmlPath = path.resolve(__dirname, '../../client/html/main.html');
    const html = fs.readFileSync(mainHtmlPath, 'utf-8');

    const savesGridMatch = html.match(/<div class="saves-grid">([\s\S]*?)<\/div>\s*<div class="combat-grid">/);
    expect(savesGridMatch).not.toBeNull();
    const savesGridHtml = savesGridMatch![1];

    const summaryCards = savesGridHtml.match(/class="skill-card dashboard-summary-card"/g) || [];
    expect(summaryCards).toHaveLength(2);

    expect(savesGridHtml).toContain('Armor Class');
    expect(savesGridHtml).toContain('Saving Throws');

    ['acValue', 'touchAcValue', 'flatFootedAcValue', 'fortBonus', 'refBonus', 'willBonus'].forEach(id => {
      expect(savesGridHtml).toContain(`id="${id}"`);
    });
  });
});
