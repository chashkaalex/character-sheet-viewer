import { evaluateHorizontalSwipe } from '../../client/ts/section_navigation_script';

describe('Horizontal swipe section navigation', () => {
  describe('evaluateHorizontalSwipe', () => {
    test('returns "next" on crisp leftward swipe and "prev" on crisp rightward swipe', () => {
      expect(evaluateHorizontalSwipe(250, 300, 150, 310, 200)).toBe('next');
      expect(evaluateHorizontalSwipe(100, 300, 190, 285, 180)).toBe('prev');
    });

    test('ignores short swipes below minimum distance', () => {
      expect(evaluateHorizontalSwipe(200, 300, 160, 300, 150)).toBeNull();
      expect(evaluateHorizontalSwipe(200, 300, 245, 300, 150)).toBeNull();
    });

    test('ignores vertical or diagonal scrolling gestures', () => {
      expect(evaluateHorizontalSwipe(200, 300, 120, 370, 200)).toBeNull();
      expect(evaluateHorizontalSwipe(200, 300, 210, 120, 200)).toBeNull();
    });

    test('ignores slow drags exceeding max duration', () => {
      expect(evaluateHorizontalSwipe(300, 300, 100, 300, 750)).toBeNull();
    });
  });

  describe('DOM touchstart / touchend integration', () => {
    const originalDocument = (global as any).document;

    afterEach(() => {
      (global as any).document = originalDocument;
      jest.resetModules();
    });

    function setupMockDocument(sectionCount = 4) {
      const listeners: Record<string, Array<(e: any) => void>> = {};
      const makeEl = () => {
        const classes = new Set<string>();
        return {
          style: { display: '' },
          classList: {
            toggle: (cls: string, force?: boolean) => {
              if (force) classes.add(cls);
              else classes.delete(cls);
            },
            contains: (cls: string) => classes.has(cls)
          },
          addEventListener: jest.fn()
        };
      };

      const sections = Array.from({ length: sectionCount }, makeEl);
      const titles = Array.from({ length: sectionCount }, makeEl);
      sections[0].classList.toggle('active', true);
      titles[0].classList.toggle('active', true);

      (global as any).document = {
        body: {},
        querySelectorAll: (sel: string) => {
          if (sel === '.section') return sections;
          if (sel === '.section-title') return titles;
          return [];
        },
        addEventListener: (type: string, fn: (e: any) => void) => {
          if (!listeners[type]) listeners[type] = [];
          listeners[type].push(fn);
        }
      };

      let mod: any;
      jest.isolateModules(() => {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        mod = require('../../client/ts/section_navigation_script');
      });

      const getActiveIndex = () => sections.findIndex(s => s.classList.contains('active'));
      const dispatch = (type: string, event: any) => {
        (listeners[type] || []).forEach(fn => fn(event));
      };

      return { mod, sections, titles, getActiveIndex, dispatch, listeners };
    }

    test('switches exactly one section on a long horizontal swipe (does not fire on touchmove)', () => {
      const { getActiveIndex, dispatch, listeners } = setupMockDocument(4);

      expect(listeners['touchmove']).toBeUndefined();
      expect(getActiveIndex()).toBe(0);

      // Long 300px leftward swipe -> should advance only 1 section (0 -> 1)
      dispatch('touchstart', { touches: [{ clientX: 340, clientY: 200 }], target: null });
      dispatch('touchend', { changedTouches: [{ clientX: 40, clientY: 205 }] });
      expect(getActiveIndex()).toBe(1);

      // Rightward swipe -> should go back 1 section (1 -> 0)
      dispatch('touchstart', { touches: [{ clientX: 50, clientY: 200 }], target: null });
      dispatch('touchend', { changedTouches: [{ clientX: 160, clientY: 210 }] });
      expect(getActiveIndex()).toBe(0);
    });

    test('ignores multi-touch gestures, touchcancel, and touches inside popups/modals/inputs', () => {
      const { getActiveIndex, dispatch } = setupMockDocument(4);

      // Multi-touch (pinch zoom)
      dispatch('touchstart', {
        touches: [{ clientX: 300, clientY: 200 }, { clientX: 100, clientY: 200 }],
        target: null
      });
      dispatch('touchend', { changedTouches: [{ clientX: 50, clientY: 200 }] });
      expect(getActiveIndex()).toBe(0);

      // Touch inside .spell-popup
      const popupTarget = {
        closest: (selector: string) => (selector.includes('.spell-popup') ? {} : null)
      };
      dispatch('touchstart', { touches: [{ clientX: 300, clientY: 200 }], target: popupTarget });
      dispatch('touchend', { changedTouches: [{ clientX: 50, clientY: 200 }] });
      expect(getActiveIndex()).toBe(0);

      // Touch cancelled before touchend
      dispatch('touchstart', { touches: [{ clientX: 300, clientY: 200 }], target: null });
      dispatch('touchcancel', {});
      dispatch('touchend', { changedTouches: [{ clientX: 50, clientY: 200 }] });
      expect(getActiveIndex()).toBe(0);
    });
  });
});
