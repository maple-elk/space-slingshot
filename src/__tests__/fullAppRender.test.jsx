import { describe, it, expect } from 'vitest';
import React, { act } from 'react';
import { renderToString } from 'react-dom/server';
import { createRoot } from 'react-dom/client';
import App from '../App';
import SpaceSlingshot from '../components/SpaceSlingshot';

describe('Full App Rendering', () => {
  it('renders App component to string without crashing', () => {
    const html = renderToString(<App />);
    expect(html).toContain('app-container');
    expect(html).toContain('Space Slingshot');
  });

  it('renders SpaceSlingshot component to string without crashing or rendering NaN metrics', () => {
    const html = renderToString(<SpaceSlingshot soundEnabled={true} onToggleSound={() => {}} isFullscreen={false} onToggleFullscreen={() => {}} />);
    expect(html).toContain('slingshot-telemetry-bar');
    expect(html).toContain('slingshot-launch-bar');
    expect(html).toContain('Launch [Space]');
    expect(html).toContain('telemetry-stats');
    expect(html).toContain('Fullscreen');
    expect(html).not.toContain('NaN');
  });

  it('toggles fullscreen cleanly on iPad/Safari when requestFullscreen is unavailable', () => {
    const origReq = document.documentElement.requestFullscreen;
    const origWebkitReq = document.documentElement.webkitRequestFullscreen;
    Object.defineProperty(document.documentElement, 'requestFullscreen', {
      value: undefined,
      configurable: true,
    });
    Object.defineProperty(document.documentElement, 'webkitRequestFullscreen', {
      value: undefined,
      configurable: true,
    });

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    try {
      act(() => {
        root.render(<App />);
      });
      const fsBtn = container.querySelector('button[title="Enter Fullscreen"]');
      expect(fsBtn).not.toBeNull();
      expect(() => {
        act(() => {
          fsBtn.click();
        });
      }).not.toThrow();
      expect(container.querySelector('.is-fullscreen')).not.toBeNull();
      expect(container.querySelector('button[title="Exit Fullscreen"]')).not.toBeNull();
    } finally {
      act(() => {
        root.unmount();
      });
      container.remove();
      Object.defineProperty(document.documentElement, 'requestFullscreen', {
        value: origReq,
        configurable: true,
      });
      Object.defineProperty(document.documentElement, 'webkitRequestFullscreen', {
        value: origWebkitReq,
        configurable: true,
      });
    }
  });
});
