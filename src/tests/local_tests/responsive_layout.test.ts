import * as fs from 'fs';
import * as path from 'path';

describe('Phase 1 & 2: Responsive Shell, GAS Viewport & 2-Column Dashboard Layout', () => {
  const rootDir = path.resolve(__dirname, '../../..');

  test('gas_server.ts configures mobile viewport meta tag on HtmlOutput in doGet', () => {
    const gasServer = fs.readFileSync(path.join(rootDir, 'src/server/services/gas_server.ts'), 'utf-8');
    const matches = gasServer.match(/addMetaTag\(\s*'viewport'\s*,\s*'width=device-width,\s*initial-scale=1'\s*\)/g) || [];
    expect(matches.length).toBeGreaterThanOrEqual(2);
  });

  test('main.html organizes dashboard into responsive grid areas (hp, combat, controls, statuses)', () => {
    const mainHtml = fs.readFileSync(path.join(rootDir, 'src/client/html/main.html'), 'utf-8');
    expect(mainHtml).toContain('class="dashboard-layout"');
    expect(mainHtml).toContain('class="dashboard-hp-area"');
    expect(mainHtml).toContain('class="dashboard-combat-area"');
    expect(mainHtml).toContain('class="dashboard-controls-area"');
    expect(mainHtml).toContain('class="dashboard-statuses-area"');
  });

  test('stylesheet.css defines wide desktop 2-column grid, consistent container width across tabs, and phone edge-to-edge rules', () => {
    const styleDir = path.join(rootDir, 'src/client/style');
    const manifest = fs.readFileSync(path.join(styleDir, 'stylesheet.css'), 'utf-8');
    const importedFiles = [...manifest.matchAll(/@import\s+['"](.+?)['"];/g)].map((m) => m[1]);
    const css = [manifest, ...importedFiles.map((f) => fs.readFileSync(path.join(styleDir, f), 'utf-8'))].join('\n');
    expect(css).toContain('.character-sheet-container');
    expect(css).toContain('max-width: min(1600px, 96vw)');
    expect(css).toContain('@media (min-width: 1100px)');
    expect(css).toContain('grid-template-rows: auto auto minmax(0, 1fr);');
    expect(css).toContain('"hp controls"');
    expect(css).toContain('"quick-actions quick-actions"');
    expect(css).toContain('"combat statuses"');
    expect(css).toContain('@media (max-width: 640px)');
    expect(css).toContain('grid-template-columns: repeat(4, 1fr)');
  });
});
