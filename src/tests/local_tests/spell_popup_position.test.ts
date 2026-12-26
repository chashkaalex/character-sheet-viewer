import * as fs from 'fs';
import * as path from 'path';
import { positionPopup } from '../../client/ts/spells/spell_popup';

function createMockElement(rect: Partial<DOMRect>): HTMLElement {
  const fullRect: DOMRect = {
    x: rect.left ?? 0,
    y: rect.top ?? 0,
    left: rect.left ?? 0,
    right: rect.right ?? (rect.left ?? 0) + (rect.width ?? 0),
    top: rect.top ?? 0,
    bottom: rect.bottom ?? (rect.top ?? 0) + (rect.height ?? 0),
    width: rect.width ?? ((rect.right ?? 0) - (rect.left ?? 0)),
    height: rect.height ?? ((rect.bottom ?? 0) - (rect.top ?? 0)),
    toJSON: () => ({})
  };
  return {
    style: { left: '', top: '', transform: '' },
    getBoundingClientRect: () => fullRect
  } as unknown as HTMLElement;
}

describe('Issue #4: Spell confirmation popup positioning & mobile viewport clamping', () => {
  const originalWindow = (global as any).window;
  let listeners: Record<string, Array<() => void>> = {};

  function setViewport(width: number, height: number) {
    (global as any).window = {
      ...(originalWindow || {}),
      innerWidth: width,
      innerHeight: height,
      addEventListener: (event: string, fn: () => void) => {
        if (!listeners[event]) listeners[event] = [];
        listeners[event].push(fn);
      },
      removeEventListener: (event: string, fn: () => void) => {
        if (!listeners[event]) return;
        listeners[event] = listeners[event].filter(h => h !== fn);
      }
    };
  }

  beforeEach(() => {
    listeners = {};
  });

  afterEach(() => {
    (global as any).window = originalWindow;
  });

  test('uses CSS viewport centering on Android portrait (360x740) and stays centered on landscape rotation (740x360)', () => {
    setViewport(360, 740);
    const popup = createMockElement({ width: 340, height: 320 });
    const target = createMockElement({ left: 80, right: 200, top: 400, bottom: 440, width: 120, height: 40 });

    positionPopup(popup, target);

    expect(popup.style.left).toBe('50%');
    expect(popup.style.top).toBe('50%');
    expect(popup.style.transform).toBe('translate(-50%, -50%)');

    // Simulate rotating phone from portrait (360x740) to landscape (740x360)
    (global as any).window.innerWidth = 740;
    (global as any).window.innerHeight = 360;
    (listeners['resize'] || []).forEach(fn => fn());

    expect(popup.style.left).toBe('50%');
    expect(popup.style.top).toBe('50%');
    expect(popup.style.transform).toBe('translate(-50%, -50%)');
  });

  test('falls back to horizontal centering on tablet (700x900) when neither right nor left has space', () => {
    setViewport(700, 900);
    const popup = createMockElement({ width: 360, height: 300 });
    const target = createMockElement({ left: 250, right: 450, top: 300, bottom: 340, width: 200, height: 40 });

    positionPopup(popup, target);

    const left = parseInt(popup.style.left, 10);
    expect(popup.style.transform).toBe('');
    expect(left).toBe(170);
    expect(left).toBeGreaterThanOrEqual(10);
    expect(left + 360).toBeLessThanOrEqual(690);
  });

  test('anchors to the right on desktop when space permits, and flips left near right edge', () => {
    setViewport(1440, 900);
    const popup = createMockElement({ width: 340, height: 260 });

    const leftTarget = createMockElement({ left: 100, right: 220, top: 200, bottom: 240, width: 120, height: 40 });
    positionPopup(popup, leftTarget);
    expect(parseInt(popup.style.left, 10)).toBe(230);
    expect(parseInt(popup.style.top, 10)).toBe(90);

    const rightTarget = createMockElement({ left: 1200, right: 1350, top: 820, bottom: 860, width: 150, height: 40 });
    positionPopup(popup, rightTarget);
    expect(parseInt(popup.style.left, 10)).toBe(850);
    // Clamped to viewport bottom margin (900 - 260 - 10 = 630)
    expect(parseInt(popup.style.top, 10)).toBe(630);
  });

  test('CSS keeps .spell-popup fixed, border-box, and scrollable within mobile viewports', () => {
    const overlaysCss = fs.readFileSync(
      path.resolve(__dirname, '../../client/style/overlays.css'),
      'utf8'
    );
    const responsiveCss = fs.readFileSync(
      path.resolve(__dirname, '../../client/style/responsive.css'),
      'utf8'
    );

    const spellPopupBlock = overlaysCss.match(/\.spell-popup\s*\{[^}]*\}/)?.[0] || '';
    expect(spellPopupBlock).toContain('position: fixed;');
    expect(spellPopupBlock).toContain('box-sizing: border-box;');
    expect(spellPopupBlock).toContain('overflow-y: auto;');

    expect(responsiveCss).toMatch(/\.spell-popup\s*\{[^}]*min-width:\s*0;/);
    expect(responsiveCss).toMatch(/\.spell-popup\s*\{[^}]*width:\s*calc\(100vw - 20px\);/);
  });
});
