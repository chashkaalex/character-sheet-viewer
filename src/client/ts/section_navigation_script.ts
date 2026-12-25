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

  document.addEventListener('touchstart', (event) => {
    touchStartX = event.touches[0].clientX;
  });

  document.addEventListener('touchmove', (event) => {
    const touchEndX = event.touches[0].clientX;
    if (touchStartX - touchEndX > 250) {
      nextSection();
    } else if (touchEndX - touchStartX > 250) {
      prevSection();
    }
  });
}
