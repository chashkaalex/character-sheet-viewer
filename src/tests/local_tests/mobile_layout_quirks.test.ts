import * as fs from 'fs';
import * as path from 'path';

describe('Mobile layout quirks: header version row & dashboard overflow prevention', () => {
  const mainHtml = fs.readFileSync(
    path.resolve(__dirname, '../../client/html/main.html'),
    'utf8'
  );
  const baseCss = fs.readFileSync(
    path.resolve(__dirname, '../../client/style/base.css'),
    'utf8'
  );
  const dashboardCss = fs.readFileSync(
    path.resolve(__dirname, '../../client/style/dashboard.css'),
    'utf8'
  );
  const responsiveCss = fs.readFileSync(
    path.resolve(__dirname, '../../client/style/responsive.css'),
    'utf8'
  );

  test('places #appVersionBadge in its own .header-version-row above .header-top-row', () => {
    const versionRowIdx = mainHtml.indexOf('class="header-version-row"');
    const badgeIdx = mainHtml.indexOf('id="appVersionBadge"');
    const topRowIdx = mainHtml.indexOf('class="header-top-row"');

    expect(versionRowIdx).toBeGreaterThan(-1);
    expect(badgeIdx).toBeGreaterThan(versionRowIdx);
    expect(topRowIdx).toBeGreaterThan(badgeIdx);
  });

  test('prevents Dashboard horizontal overflow on mobile viewports', () => {
    expect(baseCss).toMatch(/\.dashboard-layout\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\);/);
    expect(dashboardCss).toMatch(/\.stats-container\s*\{[^}]*minmax\(min\(100%,\s*300px\),\s*1fr\)/);
    expect(dashboardCss).toMatch(/\.stat-group-header\s*\{[^}]*flex-wrap:\s*wrap;/);
    expect(dashboardCss).toMatch(/\.status-preset-select\s*\{[^}]*min-width:\s*0;[^}]*max-width:\s*100%;/);
    expect(responsiveCss).toMatch(/overflow-x:\s*clip;/);
  });

  test('wraps character name and (Race Classes) cleanly onto separate rows when space is tight', () => {
    const charScript = fs.readFileSync(
      path.resolve(__dirname, '../../client/ts/character_script.ts'),
      'utf8'
    );
    expect(charScript).toContain('class="character-name-primary"');
    expect(charScript).toContain('class="character-name-meta"');
    expect(baseCss).toMatch(/\.header h1\s*\{[^}]*display:\s*flex;[^}]*flex-wrap:\s*wrap;/);
    expect(responsiveCss).toMatch(/\.header h1\s*\{[^}]*justify-content:\s*center;/);
  });
});
