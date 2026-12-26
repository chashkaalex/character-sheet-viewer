let currentSection = 0;

function getSections(): NodeListOf<Element> | Element[] {
  return typeof document !== 'undefined' && typeof document.querySelectorAll === 'function'
    ? document.querySelectorAll('.section')
    : [];
}

function getSectionTitles(): NodeListOf<Element> | Element[] {
  return typeof document !== 'undefined' && typeof document.querySelectorAll === 'function'
    ? document.querySelectorAll('.section-title')
    : [];
}

function isSectionVisible(index: number): boolean {
  const titles = getSectionTitles();
  const title = titles[index] as HTMLElement | undefined;
  if (!title) return false;
  return title.style.display !== 'none';
}

export function showSection(index: number): void {
  currentSection = index;
  getSections().forEach((section, i) => {
    section.classList.toggle('active', i === index);
  });
  getSectionTitles().forEach((title, i) => {
    title.classList.toggle('active', i === index);
  });
}

export function nextSection(): void {
  const sections = getSections();
  if (sections.length === 0) return;
  for (let step = 1; step <= sections.length; step++) {
    const candidate = (currentSection + step) % sections.length;
    if (isSectionVisible(candidate)) {
      showSection(candidate);
      return;
    }
  }
}

export function prevSection(): void {
  const sections = getSections();
  if (sections.length === 0) return;
  for (let step = 1; step <= sections.length; step++) {
    const candidate = (currentSection - step + sections.length) % sections.length;
    if (isSectionVisible(candidate)) {
      showSection(candidate);
      return;
    }
  }
}

export const SWIPE_MIN_DISTANCE_PX = 60;
export const SWIPE_MAX_DURATION_MS = 600;
export const SWIPE_HORIZONTAL_RATIO = 1.5;

function shouldIgnoreSwipeTarget(target: EventTarget | null): boolean {
  if (!target || typeof (target as HTMLElement).closest !== 'function') {
    return false;
  }
  const el = target as HTMLElement;
  if (el.closest('input, textarea, select, option, .spell-popup, .spell-popup-overlay, .modal, [role="dialog"]')) {
    return true;
  }
  // Ignore swipes originating inside a horizontally scrollable container
  let current: HTMLElement | null = el;
  while (current && current !== document.body) {
    if (current.scrollWidth > current.clientWidth + 1) {
      const style = typeof window !== 'undefined' && typeof window.getComputedStyle === 'function'
        ? window.getComputedStyle(current)
        : null;
      const overflowX = style?.overflowX || '';
      if (overflowX === 'auto' || overflowX === 'scroll') {
        return true;
      }
    }
    current = current.parentElement;
  }
  return false;
}

export function evaluateHorizontalSwipe(
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  elapsedMs: number
): 'next' | 'prev' | null {
  if (elapsedMs > SWIPE_MAX_DURATION_MS) {
    return null;
  }
  const dx = endX - startX;
  const dy = endY - startY;
  const absDx = Math.abs(dx);
  const absDy = Math.abs(dy);

  if (absDx < SWIPE_MIN_DISTANCE_PX) {
    return null;
  }
  if (absDx <= absDy * SWIPE_HORIZONTAL_RATIO) {
    return null;
  }

  return dx < 0 ? 'next' : 'prev';
}

if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  // Add click handlers for section titles
  getSectionTitles().forEach((title, index) => {
    title.addEventListener('click', () => {
      showSection(index);
    });
  });

  document.addEventListener('keydown', (event) => {
    const activeTag = (document.activeElement?.tagName || '').toUpperCase();
    if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') {
      return;
    }
    if (event.key === 'ArrowRight') {
      nextSection();
    } else if (event.key === 'ArrowLeft') {
      prevSection();
    }
  });

  let touchStartX = 0;
  let touchStartY = 0;
  let touchStartTime = 0;
  let touchActive = false;

  document.addEventListener('touchstart', (event) => {
    if (event.touches.length !== 1 || shouldIgnoreSwipeTarget(event.target)) {
      touchActive = false;
      return;
    }
    touchStartX = event.touches[0].clientX;
    touchStartY = event.touches[0].clientY;
    touchStartTime = Date.now();
    touchActive = true;
  }, { passive: true });

  document.addEventListener('touchcancel', () => {
    touchActive = false;
  }, { passive: true });

  document.addEventListener('touchend', (event) => {
    if (!touchActive || event.changedTouches.length === 0) {
      touchActive = false;
      return;
    }
    touchActive = false;

    const touch = event.changedTouches[0];
    const direction = evaluateHorizontalSwipe(
      touchStartX,
      touchStartY,
      touch.clientX,
      touch.clientY,
      Date.now() - touchStartTime
    );

    if (direction === 'next') {
      nextSection();
    } else if (direction === 'prev') {
      prevSection();
    }
  }, { passive: true });
}
