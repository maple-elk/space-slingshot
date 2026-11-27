import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { vi } from 'vitest';
import App from '../../src/App.jsx';
import { simulateTrajectory } from '../../src/game/ai/trajectorySimulator.js';

export function setViewport(width, height) {
  act(() => {
    window.innerWidth = width;
    window.innerHeight = height;
    window.dispatchEvent(new Event('resize'));
  });
}

export function mountApp({ url = '/', viewport = { width: 1280, height: 800 } } = {}) {
  window.history.replaceState(null, '', url);
  window.innerWidth = viewport.width;
  window.innerHeight = viewport.height;

  const container = document.createElement('div');
  container.id = 'e2e-root';
  document.body.appendChild(container);

  const root = createRoot(container);
  act(() => {
    root.render(<App />);
  });

  return {
    container,
    root,
    unmount() {
      act(() => {
        root.unmount();
      });
      if (container.parentNode) {
        container.parentNode.removeChild(container);
      }
    },
  };
}

export function unmountApp(mounted) {
  if (!mounted) return;
  mounted.unmount();
}

export function clickElement(el) {
  act(() => {
    el.click();
  });
}

export function setRangeValue(inputEl, value) {
  const nativeSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  act(() => {
    if (nativeSetter) {
      nativeSetter.call(inputEl, String(value));
    } else {
      inputEl.value = String(value);
    }
    inputEl.dispatchEvent(new Event('input', { bubbles: true }));
    inputEl.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

export function pressKey(code, { key = code, shiftKey = false, target = window } = {}) {
  act(() => {
    const evt = new KeyboardEvent('keydown', {
      code,
      key,
      shiftKey,
      bubbles: true,
      cancelable: true,
    });
    target.dispatchEvent(evt);
  });
}

export function dragPointerOnElement(el, startClient, endClient, steps = 4) {
  act(() => {
    el.dispatchEvent(
      new PointerEvent('pointerdown', {
        clientX: startClient.x,
        clientY: startClient.y,
        pointerId: 1,
        bubbles: true,
        cancelable: true,
      })
    );
  });

  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const clientX = startClient.x + (endClient.x - startClient.x) * t;
    const clientY = startClient.y + (endClient.y - startClient.y) * t;
    act(() => {
      el.dispatchEvent(
        new PointerEvent('pointermove', {
          clientX,
          clientY,
          pointerId: 1,
          bubbles: true,
          cancelable: true,
        })
      );
    });
  }

  act(() => {
    el.dispatchEvent(
      new PointerEvent('pointerup', {
        clientX: endClient.x,
        clientY: endClient.y,
        pointerId: 1,
        bubbles: true,
        cancelable: true,
      })
    );
  });
}

export function advanceFrames(count, frameMs = 17) {
  for (let i = 0; i < count; i++) {
    act(() => {
      vi.advanceTimersByTime(frameMs);
    });
  }
}

export function advanceUntil(predicate, maxFrames = 650, frameMs = 17) {
  for (let i = 0; i < maxFrames; i++) {
    if (predicate()) return true;
    act(() => {
      vi.advanceTimersByTime(frameMs);
    });
  }
  return Boolean(predicate());
}

export async function flushTimers(ms = 80) {
  await act(async () => {
    vi.advanceTimersByTime(ms);
    await Promise.resolve();
  });
}

export async function flushMicrotasks() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

export function queryByText(container, textOrRegex, selector = '*') {
  const nodes = Array.from(container.querySelectorAll(selector));
  const matches = nodes.filter((node) => {
    const text = (node.textContent || '').trim();
    if (textOrRegex instanceof RegExp) return textOrRegex.test(text);
    return text.includes(textOrRegex);
  });
  return matches.find((node) => !matches.some((other) => other !== node && node.contains(other))) || null;
}

export function queryAllByText(container, textOrRegex, selector = '*') {
  const nodes = Array.from(container.querySelectorAll(selector));
  return nodes.filter((node) => {
    const text = (node.textContent || '').trim();
    if (textOrRegex instanceof RegExp) return textOrRegex.test(text);
    return text.includes(textOrRegex);
  });
}

export function queryButton(container, labelOrRegex) {
  const buttons = Array.from(container.querySelectorAll('button'));
  return (
    buttons.find((btn) => {
      const haystack = `${btn.textContent || ''} ${btn.getAttribute('aria-label') || ''} ${btn.getAttribute('title') || ''}`.trim();
      if (labelOrRegex instanceof RegExp) return labelOrRegex.test(haystack);
      return haystack.includes(labelOrRegex);
    }) || null
  );
}

export function getSvg(container) {
  return container.querySelector('svg.space-viewport') || container.querySelector('svg');
}

export function isElementHiddenInDom(el) {
  if (!el) return true;
  let cur = el;
  while (cur && cur.nodeType === 1) {
    if (cur.hidden || cur.getAttribute('aria-hidden') === 'true') return true;
    if (cur.style && (cur.style.display === 'none' || cur.style.visibility === 'hidden')) return true;
    cur = cur.parentElement;
  }
  return false;
}

function matchesMediaCondition(mediaText, width) {
  if (!mediaText) return true;
  const maxW = mediaText.match(/max-width:\s*(\d+)px/i);
  const minW = mediaText.match(/min-width:\s*(\d+)px/i);
  let ok = true;
  if (maxW) ok = ok && width <= Number(maxW[1]);
  if (minW) ok = ok && width >= Number(minW[1]);
  return ok;
}

function selectorMatchesExact(selectorText, targetSelector) {
  if (!selectorText) return false;
  return selectorText.split(',').some((s) => s.trim() === targetSelector);
}

export function getMatchingCssDeclarations(targetSelector, viewportWidth) {
  const merged = {};
  for (const sheet of Array.from(document.styleSheets || [])) {
    let rules;
    try {
      rules = Array.from(sheet.cssRules || []);
    } catch {
      continue;
    }

    for (const rule of rules) {
      if (rule.selectorText && selectorMatchesExact(rule.selectorText, targetSelector)) {
        for (let i = 0; i < rule.style.length; i++) {
          const prop = rule.style[i];
          merged[prop] = rule.style.getPropertyValue(prop);
        }
      } else if (rule.media && rule.cssRules) {
        if (matchesMediaCondition(rule.media.mediaText, viewportWidth)) {
          for (const innerRule of Array.from(rule.cssRules)) {
            if (innerRule.selectorText && selectorMatchesExact(innerRule.selectorText, targetSelector)) {
              for (let i = 0; i < innerRule.style.length; i++) {
                const prop = innerRule.style[i];
                merged[prop] = innerRule.style.getPropertyValue(prop);
              }
            }
          }
        }
      }
    }
  }
  return merged;
}

export function getAudioEvents() {
  return globalThis.__e2eAudioEvents;
}

export function getUrlSearchParams() {
  return new URLSearchParams(window.location.search);
}

export function findSliderByLabel(container, labelRegex) {
  const groups = Array.from(container.querySelectorAll('.launch-control-group, .slider-group, label'));
  for (const group of groups) {
    if (labelRegex.test(group.textContent || '')) {
      const input = group.querySelector('input[type="range"]');
      if (input) return input;
    }
  }
  return null;
}

export function findCheckboxByLabel(container, labelRegex) {
  const labels = Array.from(container.querySelectorAll('label'));
  for (const label of labels) {
    if (labelRegex.test(label.textContent || '')) {
      const input = label.querySelector('input[type="checkbox"]');
      if (input) return input;
    }
  }
  return null;
}

export function findAimHandle(svg) {
  if (!svg) return null;
  const circles = Array.from(svg.querySelectorAll('circle'));
  return circles.find((c) => (c.getAttribute('style') || '').includes('grab')) || null;
}

export function getShipSvgPos(svg, isPlayer2 = false) {
  if (!svg) return null;
  const groups = Array.from(svg.querySelectorAll('g[transform^="translate("]'));
  for (const g of groups) {
    const poly = g.querySelector('polygon');
    if (!poly) continue;
    const fill = (poly.getAttribute('fill') || '').toLowerCase();
    const isP1Poly = fill === '#3b82f6';
    const isP2Poly = fill === '#ef4444';
    if ((isPlayer2 && isP2Poly) || (!isPlayer2 && isP1Poly)) {
      const match = (g.getAttribute('transform') || '').match(/translate\(\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\)/);
      if (match) {
        return { x: Number(match[1]), y: Number(match[2]) };
      }
    }
  }
  return null;
}

export function aimViaSvgHandle(container, angleDeg, power, isPlayer2 = false) {
  const svg = getSvg(container);
  const handle = findAimHandle(svg);
  const shipPos = getShipSvgPos(svg, isPlayer2);
  if (!svg || !handle || !shipPos) return false;

  const startX = Number(handle.getAttribute('cx') || shipPos.x);
  const startY = Number(handle.getAttribute('cy') || shipPos.y);
  const rad = (angleDeg * Math.PI) / 180;
  const endX = shipPos.x + power * 1.7 * Math.cos(rad);
  const endY = shipPos.y + power * 1.7 * Math.sin(rad);

  dragPointerOnElement(handle, { x: startX, y: startY }, { x: endX, y: endY }, 2);
  return true;
}

export function findIntegerSolution(level, { gravityG = 400, shooter = 'player', maxFrames = 650 } = {}) {
  if (!level) return null;
  const startPos = shooter === 'enemy' || shooter === 'player2' ? level.enemyShip : level.ship;
  if (!startPos) return null;

  const expectedOutcome =
    shooter === 'enemy'
      ? 'hit_player'
      : shooter === 'player1'
      ? 'hit_p2'
      : shooter === 'player2'
      ? 'hit_p1'
      : 'target';

  const powers = [45, 55, 35, 50, 40, 60, 30, 25];
  // Coarse 5-degree pass first, then fine 1-degree pass
  for (const step of [5, 1]) {
    for (let angleDeg = 0; angleDeg < 360; angleDeg += step) {
      if (step === 1 && angleDeg % 5 === 0) continue;
      for (const power of powers) {
        const res = simulateTrajectory({
          startPos,
          angleDeg,
          power,
          level,
          gravityG,
          maxFrames,
          shooter,
        });
        if (res.outcome === expectedOutcome) {
          return { angleDeg, power, frames: res.frames, outcome: res.outcome };
        }
      }
    }
  }
  return null;
}

export function openConfigDrawer(container) {
  const existing = container.querySelector('[role="dialog"]') || container.querySelector('.slingshot-config-drawer');
  if (existing) return existing;
  const menuBtn = queryButton(container, /Menu & Settings|Open Game Menu/i);
  if (!menuBtn) return null;
  clickElement(menuBtn);
  return container.querySelector('[role="dialog"]') || container.querySelector('.slingshot-config-drawer');
}

export function switchDrawerTabIfPresent(drawer, tabRegex) {
  if (!drawer) return null;
  const tab = queryButton(drawer, tabRegex);
  if (tab && (tab.getAttribute('role') === 'tab' || tab.closest('[role="tablist"]'))) {
    clickElement(tab);
    return tab;
  }
  return null;
}

