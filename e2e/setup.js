import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, afterEach, vi } from 'vitest';

// React 19 act() environment flag
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// Audio spy log (installed before src/utils/audio.js caches AudioContext)
globalThis.__e2eAudioEvents = {
  oscillators: [],
  gains: [],
  resumed: 0,
};

function createAudioParam(records, paramName) {
  return {
    value: 0,
    setValueAtTime(value, time) {
      records.push({ param: paramName, method: 'setValueAtTime', value, time });
    },
    exponentialRampToValueAtTime(value, time) {
      records.push({ param: paramName, method: 'exponentialRampToValueAtTime', value, time });
    },
    linearRampToValueAtTime(value, time) {
      records.push({ param: paramName, method: 'linearRampToValueAtTime', value, time });
    },
  };
}

class MockAudioContext {
  constructor() {
    this.state = 'running';
    this.currentTime = 0;
    this.destination = {};
  }

  resume() {
    globalThis.__e2eAudioEvents.resumed += 1;
    this.state = 'running';
    return Promise.resolve();
  }

  createOscillator() {
    let oscType = 'sine';
    const record = {
      type: oscType,
      frequencyEvents: [],
      startedAt: null,
      stoppedAt: null,
    };
    globalThis.__e2eAudioEvents.oscillators.push(record);

    const osc = {
      get type() {
        return oscType;
      },
      set type(nextType) {
        oscType = nextType;
        record.type = nextType;
      },
      frequency: createAudioParam(record.frequencyEvents, 'frequency'),
      connect() {
        return this;
      },
      start(when = 0) {
        record.startedAt = when;
      },
      stop(when = 0) {
        record.stoppedAt = when;
      },
    };
    return osc;
  }

  createGain() {
    const record = { gainEvents: [] };
    globalThis.__e2eAudioEvents.gains.push(record);
    return {
      gain: createAudioParam(record.gainEvents, 'gain'),
      connect() {
        return this;
      },
    };
  }
}

if (typeof window !== 'undefined') {
  window.AudioContext = MockAudioContext;
  window.webkitAudioContext = MockAudioContext;
}

// ResizeObserver shim
if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

// DOMMatrix fallback for SVG matrixTransform
if (typeof globalThis.DOMMatrix === 'undefined') {
  globalThis.DOMMatrix = class DOMMatrix {
    constructor() {
      this.a = 1;
      this.b = 0;
      this.c = 0;
      this.d = 1;
      this.e = 0;
      this.f = 0;
    }

    inverse() {
      return new globalThis.DOMMatrix();
    }
  };
}

// Reactive window.matchMedia backed by window.innerWidth / window.innerHeight
function evaluateMediaQuery(query) {
  const width = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const height = typeof window !== 'undefined' ? window.innerHeight : 800;
  const maxW = query.match(/max-width:\s*(\d+)px/i);
  const minW = query.match(/min-width:\s*(\d+)px/i);
  const maxH = query.match(/max-height:\s*(\d+)px/i);
  const minH = query.match(/min-height:\s*(\d+)px/i);

  let matches = true;
  if (maxW) matches = matches && width <= Number(maxW[1]);
  if (minW) matches = matches && width >= Number(minW[1]);
  if (maxH) matches = matches && height <= Number(maxH[1]);
  if (minH) matches = matches && height >= Number(minH[1]);
  return matches;
}

if (typeof window !== 'undefined') {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query) => ({
      matches: evaluateMediaQuery(query),
      media: query,
      onchange: null,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent() {
        return false;
      },
    }),
  });

  window.scrollTo = window.scrollTo || (() => {});
}

// SVG geometry shims (createSVGPoint & getScreenCTM)
function createSvgPointStub() {
  return {
    x: 0,
    y: 0,
    matrixTransform(matrix) {
      const a = matrix?.a ?? 1;
      const b = matrix?.b ?? 0;
      const c = matrix?.c ?? 0;
      const d = matrix?.d ?? 1;
      const e = matrix?.e ?? 0;
      const f = matrix?.f ?? 0;
      return {
        x: this.x * a + this.y * c + e,
        y: this.x * b + this.y * d + f,
      };
    },
  };
}

function getScreenCtmStub() {
  const m = new globalThis.DOMMatrix();
  if (typeof m.inverse !== 'function') {
    m.inverse = () => new globalThis.DOMMatrix();
  }
  return m;
}

if (typeof globalThis.SVGSVGElement !== 'undefined') {
  globalThis.SVGSVGElement.prototype.createSVGPoint =
    globalThis.SVGSVGElement.prototype.createSVGPoint || createSvgPointStub;
  globalThis.SVGSVGElement.prototype.getScreenCTM =
    globalThis.SVGSVGElement.prototype.getScreenCTM || getScreenCtmStub;
}

if (typeof globalThis.SVGElement !== 'undefined') {
  globalThis.SVGElement.prototype.createSVGPoint =
    globalThis.SVGElement.prototype.createSVGPoint || createSvgPointStub;
  globalThis.SVGElement.prototype.getScreenCTM =
    globalThis.SVGElement.prototype.getScreenCTM || getScreenCtmStub;
}

// PointerEvent & Element pointer capture / scrollIntoView shims
if (typeof globalThis.PointerEvent === 'undefined' && typeof globalThis.MouseEvent !== 'undefined') {
  globalThis.PointerEvent = globalThis.MouseEvent;
}

if (typeof globalThis.Element !== 'undefined') {
  globalThis.Element.prototype.setPointerCapture =
    globalThis.Element.prototype.setPointerCapture || (() => {});
  globalThis.Element.prototype.releasePointerCapture =
    globalThis.Element.prototype.releasePointerCapture || (() => {});
  globalThis.Element.prototype.scrollIntoView =
    globalThis.Element.prototype.scrollIntoView || (() => {});
}

// HTMLCanvasElement 2D context stub (prevents JSDOM warning/errors from canvas-confetti)
if (typeof globalThis.HTMLCanvasElement !== 'undefined') {
  globalThis.HTMLCanvasElement.prototype.getContext = function getContextStub() {
    return {
      canvas: this,
      clearRect() {},
      fillRect() {},
      strokeRect() {},
      save() {},
      restore() {},
      translate() {},
      rotate() {},
      scale() {},
      beginPath() {},
      arc() {},
      fill() {},
      stroke() {},
      moveTo() {},
      lineTo() {},
      closePath() {},
      fillText() {},
      measureText: () => ({ width: 0 }),
      setTransform() {},
      resetTransform() {},
    };
  };
}

// Fullscreen API shim
let mockFullscreenElement = null;

if (typeof document !== 'undefined') {
  Object.defineProperty(document, 'fullscreenElement', {
    configurable: true,
    get() {
      return mockFullscreenElement;
    },
  });

  document.exitFullscreen = function exitFullscreen() {
    mockFullscreenElement = null;
    document.dispatchEvent(new Event('fullscreenchange'));
    return Promise.resolve();
  };

  document.execCommand = vi.fn(() => true);
}

if (typeof globalThis.HTMLElement !== 'undefined') {
  globalThis.HTMLElement.prototype.requestFullscreen = function requestFullscreen() {
    mockFullscreenElement = this;
    document.dispatchEvent(new Event('fullscreenchange'));
    return Promise.resolve();
  };
}

// Clipboard API spy
if (typeof navigator !== 'undefined') {
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: vi.fn(() => Promise.resolve()),
    },
  });
}

// Load src/index.css text once for CSSStyleSheet @media inspection
const indexCssPath = path.resolve(process.cwd(), 'src/index.css');
const indexCssContent = fs.existsSync(indexCssPath) ? fs.readFileSync(indexCssPath, 'utf8') : '';

function ensureStylesheetMounted() {
  if (typeof document === 'undefined' || !indexCssContent) return;
  let styleEl = document.getElementById('e2e-index-css');
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'e2e-index-css';
    styleEl.textContent = indexCssContent;
    document.head.appendChild(styleEl);
  }
}

beforeEach(() => {
  if (typeof window !== 'undefined') {
    window.history.replaceState(null, '', '/');
    window.innerWidth = 1280;
    window.innerHeight = 800;
  }
  mockFullscreenElement = null;
  globalThis.__e2eAudioEvents.oscillators.length = 0;
  globalThis.__e2eAudioEvents.gains.length = 0;
  globalThis.__e2eAudioEvents.resumed = 0;

  if (navigator.clipboard?.writeText?.mockClear) {
    navigator.clipboard.writeText.mockClear();
  } else if (typeof navigator !== 'undefined' && navigator.clipboard) {
    navigator.clipboard.writeText = vi.fn(() => Promise.resolve());
  }
  if (document.execCommand?.mockClear) {
    document.execCommand.mockClear();
  } else if (typeof document !== 'undefined') {
    document.execCommand = vi.fn(() => true);
  }

  document.body.innerHTML = '';
  ensureStylesheetMounted();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  if (typeof window !== 'undefined') {
    window.history.replaceState(null, '', '/');
  }
  document.body.innerHTML = '';
});
