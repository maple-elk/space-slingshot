import { act } from 'react';
import { describe, it, expect, vi } from 'vitest';
import {
  mountApp,
  clickElement,
  setRangeValue,
  pressKey,
  flushTimers,
  flushMicrotasks,
  queryButton,
  queryByText,
  getUrlSearchParams,
  isElementHiddenInDom,
  findSliderByLabel,
  findCheckboxByLabel,
} from '../helpers/appHarness.jsx';

describe('F5: Simplified Menu & Config Drawer', () => {
  // Tier 1 (Happy Path)
  it('F5-T1-01: Menu & Settings opens accessible dialog with Setup (default) and Customize tabs', () => {
    const mounted = mountApp();
    try {
      const menuBtn = queryButton(mounted.container, /Menu & Settings|Open Game Menu/i);
      expect(menuBtn).not.toBeNull();
      clickElement(menuBtn);

      const dialog = mounted.container.querySelector('[role="dialog"][aria-modal="true"]');
      expect(dialog).not.toBeNull();

      const tabs = Array.from(dialog.querySelectorAll('[role="tab"]'));
      expect(tabs.length).toBeGreaterThanOrEqual(2);

      const setupTab = tabs.find((t) => /Setup/i.test(t.textContent || ''));
      const customizeTab = tabs.find((t) => /Customize/i.test(t.textContent || ''));
      expect(setupTab).not.toBeUndefined();
      expect(customizeTab).not.toBeUndefined();
      expect(setupTab.getAttribute('aria-selected')).toBe('true');
      expect(customizeTab.getAttribute('aria-selected')).toBe('false');
    } finally {
      mounted.unmount();
    }
  });

  it('F5-T1-02: default Setup tab exposes <= 8 visible interactive controls', () => {
    const mounted = mountApp();
    try {
      const menuBtn = queryButton(mounted.container, /Menu & Settings|Open Game Menu/i);
      expect(menuBtn).not.toBeNull();
      clickElement(menuBtn);

      const dialog = mounted.container.querySelector('[role="dialog"]');
      expect(dialog).not.toBeNull();

      const setupTab = Array.from(dialog.querySelectorAll('[role="tab"]')).find((t) =>
        /Setup/i.test(t.textContent || '')
      );
      expect(setupTab).not.toBeUndefined();
      expect(setupTab.getAttribute('aria-selected')).toBe('true');

      const controlsId = setupTab.getAttribute('aria-controls');
      const setupPanel =
        (controlsId && dialog.querySelector(`[id="${controlsId}"]`)) ||
        Array.from(dialog.querySelectorAll('[role="tabpanel"]')).find((p) => {
          const labelledBy = p.getAttribute('aria-labelledby');
          return (labelledBy && setupTab.id && labelledBy === setupTab.id) || !isElementHiddenInDom(p);
        });
      expect(setupPanel).not.toBeNull();
      expect(isElementHiddenInDom(setupPanel)).toBe(false);

      const interactiveEls = Array.from(
        setupPanel.querySelectorAll('button, input, select, textarea, a[href], [role="button"]')
      ).filter((el) => !isElementHiddenInDom(el));

      expect(interactiveEls.length).toBeGreaterThan(0);
      expect(interactiveEls.length).toBeLessThanOrEqual(8);
    } finally {
      mounted.unmount();
    }
  });

  it('F5-T1-03: duplicate Audio and Fullscreen buttons are absent from inside Config Drawer', () => {
    const mounted = mountApp();
    try {
      const menuBtn = queryButton(mounted.container, /Menu & Settings|Open Game Menu/i);
      expect(menuBtn).not.toBeNull();
      clickElement(menuBtn);

      const dialog = mounted.container.querySelector('[role="dialog"]') || mounted.container.querySelector('.slingshot-config-drawer');
      expect(dialog).not.toBeNull();

      const audioBtnInDrawer = queryButton(dialog, /Audio On|Mute|Unmute/i);
      const fsBtnInDrawer = queryButton(dialog, /Fullscreen/i);
      expect(audioBtnInDrawer).toBeNull();
      expect(fsBtnInDrawer).toBeNull();

      // They still exist in the top telemetry bar
      const telemetryBar = mounted.container.querySelector('.slingshot-telemetry-bar');
      expect(telemetryBar).not.toBeNull();
      expect(queryButton(telemetryBar, /Mute Audio|Unmute Audio/i)).not.toBeNull();
      expect(queryButton(telemetryBar, /Enter Fullscreen|Exit Fullscreen/i)).not.toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  it('F5-T1-04: switching to Customize tab reveals Gravity G (100..2000, default 400), boardScale, speed, planets, objects, overlays', () => {
    const mounted = mountApp();
    try {
      const menuBtn = queryButton(mounted.container, /Menu & Settings|Open Game Menu/i);
      expect(menuBtn).not.toBeNull();
      clickElement(menuBtn);

      const dialog = mounted.container.querySelector('[role="dialog"]');
      expect(dialog).not.toBeNull();
      const customizeTab = Array.from(dialog.querySelectorAll('[role="tab"]')).find((t) =>
        /Customize/i.test(t.textContent || '')
      );
      expect(customizeTab).not.toBeUndefined();
      clickElement(customizeTab);

      expect(customizeTab.getAttribute('aria-selected')).toBe('true');

      const gSlider = findSliderByLabel(dialog, /Gravity Constant/i);
      expect(gSlider).not.toBeNull();
      expect(gSlider.getAttribute('min')).toBe('100');
      expect(gSlider.getAttribute('max')).toBe('2000');
      expect(gSlider.value).toBe('400');

      expect(findSliderByLabel(dialog, /Board Scale/i)).not.toBeNull();
      expect(findSliderByLabel(dialog, /Simulation.*Speed/i)).not.toBeNull();
      expect(findCheckboxByLabel(dialog, /Black Hole/i)).not.toBeNull();
      expect(findCheckboxByLabel(dialog, /Net Gravity Vector/i)).not.toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  it('F5-T1-05: pressing Escape key or clicking backdrop / Close button closes the drawer', () => {
    const mounted = mountApp();
    try {
      const menuBtn = queryButton(mounted.container, /Menu & Settings|Open Game Menu/i);
      expect(menuBtn).not.toBeNull();

      // 1. Escape key closes
      clickElement(menuBtn);
      expect(mounted.container.querySelector('[role="dialog"]')).not.toBeNull();
      pressKey('Escape', { key: 'Escape' });
      expect(mounted.container.querySelector('[role="dialog"]')).toBeNull();

      // 2. Backdrop click closes
      clickElement(menuBtn);
      const overlay = mounted.container.querySelector('.slingshot-config-overlay');
      expect(overlay).not.toBeNull();
      clickElement(overlay);
      expect(mounted.container.querySelector('[role="dialog"]')).toBeNull();

      // 3. Close button closes
      clickElement(menuBtn);
      const dialog = mounted.container.querySelector('[role="dialog"]');
      expect(dialog).not.toBeNull();
      const closeBtn = queryButton(dialog, /Close/i);
      expect(closeBtn).not.toBeNull();
      clickElement(closeBtn);
      expect(mounted.container.querySelector('[role="dialog"]')).toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  it('F5-T1-06: deep-link ?menu=open mounts drawer open and closing clears menu=open from URL', () => {
    const mounted = mountApp({ url: '/?menu=open&seed=4242' });
    try {
      const dialog = mounted.container.querySelector('[role="dialog"]');
      expect(dialog).not.toBeNull();
      expect(getUrlSearchParams().get('menu')).toBe('open');

      pressKey('Escape', { key: 'Escape' });
      expect(mounted.container.querySelector('[role="dialog"]')).toBeNull();
      expect(getUrlSearchParams().has('menu')).toBe(false);
    } finally {
      mounted.unmount();
    }
  });

  // Tier 2 (Boundaries, Edge Cases & Error Handling)
  it('F5-T2-01: in 2P Duel mode, 1P-only pathways (Target Scored, Golden Catalog) and Hostile Enemy Interceptor are hidden or disabled', () => {
    const mounted = mountApp({ url: '/?mode=duel&seed=101&menu=open' });
    try {
      const dialog = mounted.container.querySelector('[role="dialog"]');
      expect(dialog).not.toBeNull();

      // Check across tabs if present
      const customizeTab = Array.from(dialog.querySelectorAll('[role="tab"]')).find((t) =>
        /Customize/i.test(t.textContent || '')
      );
      if (customizeTab) clickElement(customizeTab);

      const targetScoredBtn = queryButton(dialog, /Target Scored/i);
      const goldenCatalogBtn = queryButton(dialog, /Golden Catalog/i);
      const enemyCheckbox = findCheckboxByLabel(dialog, /Hostile Enemy Interceptor/i);

      if (targetScoredBtn) {
        expect(isElementHiddenInDom(targetScoredBtn) || targetScoredBtn.disabled).toBe(true);
      }
      if (goldenCatalogBtn) {
        expect(isElementHiddenInDom(goldenCatalogBtn) || goldenCatalogBtn.disabled).toBe(true);
      }
      if (enemyCheckbox) {
        expect(isElementHiddenInDom(enemyCheckbox) || enemyCheckbox.disabled).toBe(true);
      }
    } finally {
      mounted.unmount();
    }
  });

  it('F5-T2-02: Golden Preset cards in Customize are semantic <button> elements', () => {
    const mounted = mountApp({ url: '/?menu=open&mode=preset&tier=singularity' });
    try {
      const dialog = mounted.container.querySelector('[role="dialog"]');
      expect(dialog).not.toBeNull();
      const customizeTab = Array.from(dialog.querySelectorAll('[role="tab"]')).find((t) =>
        /Customize/i.test(t.textContent || '')
      );
      if (customizeTab) clickElement(customizeTab);

      const catalogBtn = queryButton(dialog, /Golden Catalog/i);
      if (catalogBtn) clickElement(catalogBtn);

      const buttonCard = queryButton(dialog, /Seed #\d+/i);
      expect(buttonCard).not.toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  it('F5-T2-03: dragging boardScale slider does not thrash level generation on every tick and commits cleanly', async () => {
    vi.useFakeTimers();
    const mounted = mountApp({ url: '/?mode=random&seed=4242&menu=open' });
    try {
      const dialog = mounted.container.querySelector('[role="dialog"]');
      expect(dialog).not.toBeNull();
      const customizeTab = Array.from(dialog.querySelectorAll('[role="tab"]')).find((t) =>
        /Customize/i.test(t.textContent || '')
      );
      if (customizeTab) clickElement(customizeTab);

      const scaleSlider = findSliderByLabel(dialog, /Board Scale/i);
      expect(scaleSlider).not.toBeNull();

      const replaceSpy = vi.spyOn(window.history, 'replaceState');
      try {
        replaceSpy.mockClear();

        // Rapidly scrub boardScale across 5 intermediate input ticks inside act()
        const nativeSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        act(() => {
          for (const v of ['0.8', '1.0', '1.2', '1.4', '1.6']) {
            nativeSetter.call(scaleSlider, v);
            scaleSlider.dispatchEvent(new Event('input', { bubbles: true }));
          }
        });

        // Immediately (before debounce/50ms timer completes), level generation must NOT have started
        expect(mounted.container.querySelector('.level-generation-modal')).toBeNull();
        expect(getUrlSearchParams().get('seed')).toBe('4242');

        // Even after 60ms (past un-debounced 50ms generation timeout), intermediate inputs must not have regenerated
        await flushTimers(60);
        expect(mounted.container.querySelector('.level-generation-modal')).toBeNull();
        expect(getUrlSearchParams().get('seed')).toBe('4242');

        // Dispatch commit (change / pointerup) and flush generation + debounce timers
        setRangeValue(scaleSlider, '1.6');
        act(() => {
          scaleSlider.dispatchEvent(new Event('pointerup', { bubbles: true }));
        });
        await flushTimers(350);

        expect(getUrlSearchParams().get('scale')).toBe('1.6');
        expect(getUrlSearchParams().get('seed')).not.toBe('4242');
        expect(mounted.container.querySelector('.level-generation-modal')).toBeNull();
      } finally {
        replaceSpy.mockRestore();
      }
    } finally {
      mounted.unmount();
    }
  });

  it('F5-T2-04: Deep Link copy button copies shareable URL via clipboard and displays Copied feedback', async () => {
    const mounted = mountApp({ url: '/?mode=random&seed=4242&menu=open' });
    try {
      const dialog = mounted.container.querySelector('[role="dialog"]') || mounted.container.querySelector('.slingshot-config-drawer');
      expect(dialog).not.toBeNull();

      let copyBtn = queryButton(dialog, /Deep Link|Copy.*Link/i);
      if (!copyBtn) {
        const customizeTab = Array.from(dialog.querySelectorAll('[role="tab"]')).find((t) =>
          /Customize/i.test(t.textContent || '')
        );
        if (customizeTab) clickElement(customizeTab);
        copyBtn = queryButton(dialog, /Deep Link|Copy.*Link/i);
      }
      expect(copyBtn).not.toBeNull();

      clickElement(copyBtn);
      await flushMicrotasks();

      expect(navigator.clipboard.writeText).toHaveBeenCalledTimes(1);
      const copiedUrl = navigator.clipboard.writeText.mock.calls[0][0];
      expect(copiedUrl).toContain('seed=4242');
      expect(queryByText(dialog, /Copied/i)).not.toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  it('F5-T2-05: toggling Celestial Objects preserves previously enabled toggles across updates', async () => {
    vi.useFakeTimers();
    const mounted = mountApp({ url: '/?mode=random&seed=4242&menu=open' });
    try {
      const dialog = mounted.container.querySelector('[role="dialog"]') || mounted.container.querySelector('.slingshot-config-drawer');
      expect(dialog).not.toBeNull();
      const customizeTab = Array.from(dialog.querySelectorAll('[role="tab"]')).find((t) =>
        /Customize/i.test(t.textContent || '')
      );
      if (customizeTab) clickElement(customizeTab);

      const bhCheckbox = findCheckboxByLabel(dialog, /Black Hole/i);
      const wormCheckbox = findCheckboxByLabel(dialog, /Wormhole/i);
      expect(bhCheckbox).not.toBeNull();
      expect(wormCheckbox).not.toBeNull();

      clickElement(bhCheckbox);
      await flushTimers(100);
      expect(bhCheckbox.checked).toBe(true);

      clickElement(wormCheckbox);
      await flushTimers(100);
      expect(bhCheckbox.checked).toBe(true);
      expect(wormCheckbox.checked).toBe(true);
      expect(getUrlSearchParams().get('bh')).toBe('1');
      expect(getUrlSearchParams().get('worm')).toBe('1');
    } finally {
      mounted.unmount();
    }
  });
});
