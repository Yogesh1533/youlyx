import { animate, stagger, hover, press } from 'motion';

const SPRING_SNAPPY = { type: 'spring', stiffness: 460, damping: 34, mass: 0.78 };
const SPRING_GENTLE = { type: 'spring', stiffness: 360, damping: 30, mass: 0.85 };
const SPRING_PILL = { type: 'spring', stiffness: 500, damping: 38, mass: 0.72 };

let activeInteractiveCleanups = [];
let prevNavPillRect = null;

export function prefersReducedMotion() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Clean up previously bound Framer Motion hover/press handlers before re-rendering a container.
 */
export function cleanupInteractiveMotion() {
  for (const stop of activeInteractiveCleanups) {
    try {
      stop();
    } catch {
      // ignore detached element cleanup
    }
  }
  activeInteractiveCleanups = [];
}

/**
 * Bind tactile Framer Motion hover & press spring micro-interactions inside a rendered root.
 */
export function bindInteractiveMotion(root) {
  cleanupInteractiveMotion();
  if (!root || prefersReducedMotion()) return;

  const buttons = root.querySelectorAll(
    '.yx-btn-primary, .yx-btn-ghost, .yx-icon-btn, .yx-seg-btn'
  );
  if (buttons.length > 0) {
    const stopPress = press(buttons, (el) => {
      animate(el, { scale: 0.965 }, { type: 'spring', stiffness: 620, damping: 32 });
      return () => {
        animate(el, { scale: 1 }, { type: 'spring', stiffness: 520, damping: 28 });
      };
    });
    activeInteractiveCleanups.push(stopPress);
  }

  const liftTargets = root.querySelectorAll('.yx-kpi-tile, .yx-action-item');
  if (liftTargets.length > 0) {
    const stopHover = hover(liftTargets, (el) => {
      animate(el, { y: -2 }, { type: 'spring', stiffness: 440, damping: 28 });
      return () => {
        animate(el, { y: 0 }, { type: 'spring', stiffness: 440, damping: 30 });
      };
    });
    activeInteractiveCleanups.push(stopHover);
  }
}

/**
 * Animate ScoreMeter SVG ring sweep + count-up and Sparkline draw-in inside a container.
 */
export function animateDataVisuals(root) {
  if (!root || prefersReducedMotion()) return;

  const rings = root.querySelectorAll('.yx-score-fill');
  rings.forEach((circle) => {
    const dashArray = Number(circle.style.strokeDasharray) || 238.8;
    const targetOffset = Number(circle.style.strokeDashoffset);
    if (!Number.isFinite(targetOffset)) return;
    animate(
      circle,
      { strokeDashoffset: [dashArray, targetOffset] },
      { duration: 0.85, ease: [0.22, 1, 0.36, 1] }
    );
  });

  const scoreNums = root.querySelectorAll('.yx-score-num');
  scoreNums.forEach((el) => {
    const target = Number(el.textContent?.trim());
    if (!Number.isFinite(target) || target <= 0) return;
    animate(0, target, {
      duration: 0.72,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (latest) => {
        el.textContent = String(Math.round(latest));
      }
    });
  });

  const sparklines = root.querySelectorAll('.yx-sparkline polyline');
  sparklines.forEach((line) => {
    try {
      const length = typeof line.getTotalLength === 'function' ? line.getTotalLength() : 0;
      if (length > 0) {
        line.style.strokeDasharray = `${length}`;
        animate(
          line,
          { strokeDashoffset: [length, 0] },
          { duration: 0.7, delay: 0.08, ease: [0.22, 1, 0.36, 1] }
        );
      }
    } catch {
      // ignore SVG length errors in headless contexts
    }
  });
}

/**
 * Choreographed Framer Motion route entrance:
 * smooth header glide + staggered spring entrance for cards, KPI tiles, and tables.
 */
export function animateRouteEntrance(canvas, { animateCards = true } = {}) {
  if (!canvas) return;

  bindInteractiveMotion(canvas);

  if (prefersReducedMotion()) return;

  if (animateCards) {
    const header = canvas.querySelector('.yx-page-header');
    if (header) {
      animate(
        header,
        { opacity: [0, 1], y: [8, 0] },
        { duration: 0.28, ease: [0.22, 1, 0.36, 1] }
      );
    }

    const items = Array.from(
      canvas.querySelectorAll(
        '.yx-hero-card, .yx-kpi-tile, .yx-card, .yx-empty-state, .yx-table-wrap, .yx-action-item'
      )
    ).filter((el) => !el.closest('.yx-card .yx-card'));

    if (items.length > 0) {
      const capped = items.slice(0, 18);
      animate(
        capped,
        { opacity: [0, 1], y: [14, 0], scale: [0.988, 1] },
        {
          ...SPRING_SNAPPY,
          delay: stagger(0.032, { startDelay: 0.025 })
        }
      );
    }

    animateDataVisuals(canvas);
  }
}

/**
 * Shared-element-style spring pill glide for the active sidebar navigation item.
 */
export function animateSidebarActiveIndicator(navEl) {
  if (!navEl) return;
  const activeItem = navEl.querySelector('.yx-nav-item.is-active');
  if (!activeItem) return;

  let pill = navEl.querySelector('.yx-nav-active-pill');
  if (!pill) {
    pill = document.createElement('div');
    pill.className = 'yx-nav-active-pill';
    pill.setAttribute('aria-hidden', 'true');
    navEl.prepend(pill);
  }

  const navRect = navEl.getBoundingClientRect();
  const targetRect = activeItem.getBoundingClientRect();
  const top = targetRect.top - navRect.top + navEl.scrollTop;
  const left = targetRect.left - navRect.left;
  const width = targetRect.width;
  const height = targetRect.height;

  if (width <= 0 || height <= 0) return;

  navEl.classList.add('has-motion-pill');

  if (prefersReducedMotion() || !prevNavPillRect) {
    pill.style.transform = `translate3d(${left}px, ${top}px, 0)`;
    pill.style.width = `${width}px`;
    pill.style.height = `${height}px`;
    pill.style.opacity = '1';
  } else {
    animate(
      pill,
      {
        x: [prevNavPillRect.left, left],
        y: [prevNavPillRect.top, top],
        width: [prevNavPillRect.width, width],
        height: [prevNavPillRect.height, height],
        opacity: 1
      },
      SPRING_PILL
    );
  }

  prevNavPillRect = { left, top, width, height };
}

/**
 * Spring open/close animations for the Cmd+K Command Palette.
 */
export function animateCmdPaletteOpen(backdrop, modal) {
  if (!backdrop) return;
  backdrop.hidden = false;
  if (prefersReducedMotion()) return;

  animate(backdrop, { opacity: [0, 1] }, { duration: 0.16, ease: 'easeOut' });
  if (modal) {
    animate(
      modal,
      { opacity: [0, 1], y: [-12, 0], scale: [0.96, 1] },
      SPRING_SNAPPY
    );
  }
}

export function animateCmdPaletteClose(backdrop, modal) {
  if (!backdrop || backdrop.hidden) return;
  if (prefersReducedMotion()) {
    backdrop.hidden = true;
    return;
  }

  const fade = animate(backdrop, { opacity: [1, 0] }, { duration: 0.14, ease: 'easeIn' });
  if (modal) {
    animate(modal, { opacity: [1, 0], y: [0, -8], scale: [1, 0.97] }, { duration: 0.13, ease: 'easeIn' });
  }
  Promise.resolve(fade)
    .then(() => {
      backdrop.hidden = true;
      backdrop.style.opacity = '';
      if (modal) {
        modal.style.opacity = '';
        modal.style.transform = '';
      }
    })
    .catch(() => {
      backdrop.hidden = true;
    });
}

/**
 * Spring pop-in for dropdown popovers (e.g. Channel Switcher menu).
 */
export function animatePopoverOpen(menuEl) {
  if (!menuEl || menuEl.hidden || prefersReducedMotion()) return;
  animate(
    menuEl,
    { opacity: [0, 1], y: [-6, 0], scale: [0.97, 1] },
    SPRING_GENTLE
  );
}

/**
 * Spring entrance & exit for bottom-right toast notifications.
 */
export function animateToastShow(toastEl) {
  if (!toastEl) return;
  toastEl.classList.add('is-visible');
  if (prefersReducedMotion()) return;
  animate(
    toastEl,
    { opacity: [0, 1], y: [18, 0], scale: [0.94, 1] },
    SPRING_SNAPPY
  );
}

export function animateToastHide(toastEl) {
  if (!toastEl) return;
  if (prefersReducedMotion()) {
    toastEl.classList.remove('is-visible');
    return;
  }
  Promise.resolve(
    animate(
      toastEl,
      { opacity: [1, 0], y: [0, 10], scale: [1, 0.96] },
      { duration: 0.18, ease: 'easeIn' }
    )
  )
    .then(() => {
      toastEl.classList.remove('is-visible');
      toastEl.style.opacity = '';
      toastEl.style.transform = '';
    })
    .catch(() => {
      toastEl.classList.remove('is-visible');
    });
}

/**
 * Subtle spring twist on the Dark/Light theme toggle icon + topbar chrome press physics.
 */
export function animateThemeToggle(btn) {
  if (!btn || prefersReducedMotion()) return;
  const svg = btn.querySelector('svg') || btn;
  animate(svg, { rotate: [-42, 0], scale: [0.8, 1] }, SPRING_SNAPPY);
}

export function bindShellChromeMotion() {
  if (prefersReducedMotion()) return;
  const chromeBtns = document.querySelectorAll('.yx-cmd-trigger, #yx-theme-toggle, #yx-mobile-menu');
  if (chromeBtns.length > 0) {
    press(chromeBtns, (el) => {
      animate(el, { scale: 0.96 }, { type: 'spring', stiffness: 600, damping: 30 });
      return () => {
        animate(el, { scale: 1 }, { type: 'spring', stiffness: 520, damping: 28 });
      };
    });
  }
}
