import * as fs from 'fs';
import * as path from 'path';

describe('UI Design System & Modular CSS Architecture (Phases U1-U7)', () => {
  const rootDir = path.resolve(__dirname, '../../..');
  const styleDir = path.join(rootDir, 'src/client/style');
  const mainHtmlPath = path.join(rootDir, 'src/client/html/main.html');

  function getImportedCssFiles(): string[] {
    const manifest = fs.readFileSync(path.join(styleDir, 'stylesheet.css'), 'utf-8');
    return [...manifest.matchAll(/@import\s+['"](.+?)['"];/g)].map((m) => m[1]);
  }

  test('stylesheet.css is a modular manifest importing focused CSS files that all exist', () => {
    const imports = getImportedCssFiles();
    expect(imports).toEqual([
      './tokens.css',
      './base.css',
      './dashboard.css',
      './abilities.css',
      './actions.css',
      './inventory.css',
      './overlays.css',
      './responsive.css'
    ]);
    for (const relPath of imports) {
      const fullPath = path.join(styleDir, relPath);
      expect(fs.existsSync(fullPath)).toBe(true);
    }
  });

  test('every CSS custom property referenced across all style files is defined in tokens.css', () => {
    const tokensCss = fs.readFileSync(path.join(styleDir, 'tokens.css'), 'utf-8');
    const definedVars = new Set(
      [...tokensCss.matchAll(/(--[a-zA-Z0-9-]+)\s*:/g)].map((m) => m[1])
    );

    const allStyleFiles = [...getImportedCssFiles(), './landing_styles.css'];
    const undefinedRefs: string[] = [];

    for (const relPath of allStyleFiles) {
      const content = fs.readFileSync(path.join(styleDir, relPath), 'utf-8');
      for (const match of content.matchAll(/var\(\s*(--[a-zA-Z0-9-]+)/g)) {
        const varName = match[1];
        if (!definedVars.has(varName)) {
          undefinedRefs.push(`${relPath}: ${varName}`);
        }
      }
    }

    expect(undefinedRefs).toEqual([]);
  });

  test('legacy off-theme hardcoded colors are eliminated across CSS modules and modals', () => {
    const allStyleFiles = [...getImportedCssFiles(), './landing_styles.css'];
    const forbiddenHexes = ['#f9f9f9', '#ddd', '#007bff', '#667eea', '#764ba2', '#fefefe'];

    for (const relPath of allStyleFiles) {
      const content = fs.readFileSync(path.join(styleDir, relPath), 'utf-8').toLowerCase();
      for (const hex of forbiddenHexes) {
        expect({ file: relPath, contains: content.includes(hex) ? hex : null }).toEqual({
          file: relPath,
          contains: null
        });
      }
    }

    const mainHtml = fs.readFileSync(mainHtmlPath, 'utf-8');
    expect(mainHtml).not.toContain('background-color:#fefefe');
    expect(mainHtml).toContain('class="modal modal-backdrop"');
    expect(mainHtml).toContain('class="modal-content party-modal-content"');
  });
});
