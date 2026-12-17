import React, { useState, useEffect, useCallback } from 'react';
import SpaceSlingshot from './components/SpaceSlingshot';

export default function App() {
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Fullscreen API toggle handler (with Safari/iPadOS fallback)
  const handleToggleFullscreen = useCallback(() => {
    const fsElement = document.fullscreenElement || document.webkitFullscreenElement;
    if (!fsElement && !isFullscreen) {
      const rootEl = document.documentElement;
      const reqFs = rootEl?.requestFullscreen || rootEl?.webkitRequestFullscreen;
      if (typeof reqFs === 'function') {
        try {
          Promise.resolve(reqFs.call(rootEl)).catch(() => {});
        } catch {
          // Fall back to CSS viewport fullscreen on restricted browsers (e.g. iOS/iPadOS Safari)
        }
      }
      setIsFullscreen(true);
    } else {
      const exitFs = document.exitFullscreen || document.webkitExitFullscreen;
      if (fsElement && typeof exitFs === 'function') {
        try {
          Promise.resolve(exitFs.call(document)).catch(() => {});
        } catch {
          // Ignore fullscreen exit errors
        }
      }
      setIsFullscreen(false);
    }
  }, [isFullscreen]);

  // Listen to native browser fullscreen change events
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement || document.webkitFullscreenElement));
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
    };
  }, []);

  return (
    <div className={`app-container ${isFullscreen ? 'is-fullscreen' : ''}`}>
      <main style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        <SpaceSlingshot
          soundEnabled={soundEnabled}
          onToggleSound={() => setSoundEnabled((v) => !v)}
          isFullscreen={isFullscreen}
          onToggleFullscreen={handleToggleFullscreen}
        />
      </main>
    </div>
  );
}
