import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  useGameLoop,
  FIXED_DT,
  MAX_PLAYER_FRAMES,
  MAX_ENEMY_FRAMES,
} from '../game/loop/useGameLoop';
import { gameEvents } from '../utils/EventBus';
import { bindGameAudioEvents } from '../utils/audio';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function createBaseLevel(overrides = {}) {
  return {
    seed: 1,
    ship: { x: 100, y: 300 },
    target: { x: 700, y: 300, radius: 24 },
    enemyShip: null,
    planets: [],
    blackHoles: [],
    asteroids: [],
    wormholes: [],
    pulsars: [],
    boosters: [],
    shields: [],
    ...overrides,
  };
}

describe('useGameLoop Hook & Semantic Audio Events', () => {
  let container;
  let root;
  let rafQueue;
  let nextRafId;
  let originalRaf;
  let originalCaf;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    rafQueue = new Map();
    nextRafId = 1;
    originalRaf = globalThis.requestAnimationFrame;
    originalCaf = globalThis.cancelAnimationFrame;
    globalThis.requestAnimationFrame = vi.fn((cb) => {
      const id = nextRafId++;
      rafQueue.set(id, cb);
      return id;
    });
    globalThis.cancelAnimationFrame = vi.fn((id) => {
      rafQueue.delete(id);
    });
    gameEvents.clear();
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    globalThis.requestAnimationFrame = originalRaf;
    globalThis.cancelAnimationFrame = originalCaf;
    vi.useRealTimers();
    gameEvents.clear();
  });

  function mountLoop(initialProps) {
    let latestApi = null;
    function Harness(props) {
      latestApi = useGameLoop(props);
      return null;
    }
    const renderProps = (props) => {
      act(() => {
        root.render(React.createElement(Harness, props));
      });
    };
    renderProps(initialProps);
    return {
      getApi: () => latestApi,
      rerender: renderProps,
    };
  }

  function stepRaf(timestamp) {
    const entries = [...rafQueue.entries()];
    rafQueue.clear();
    for (const [, cb] of entries) {
      cb(timestamp);
    }
  }

  it('exports expected fixed timestep and timeout constants', () => {
    expect(FIXED_DT).toBe(0.016);
    expect(MAX_PLAYER_FRAMES).toBe(900);
    expect(MAX_ENEMY_FRAMES).toBe(500);
  });

  it('enforces MAX_PLAYER_FRAMES timeout and emits TIMEOUT without VICTORY/CRASH', () => {
    const dispatch = vi.fn();
    const updateCameraTarget = vi.fn();
    const handleNewLevel = vi.fn();
    const emitted = [];
    gameEvents.on('TIMEOUT', (p) => emitted.push({ ev: 'TIMEOUT', p }));
    gameEvents.on('VICTORY', () => emitted.push({ ev: 'VICTORY' }));

    // Tiny velocity orbiting nowhere (stays inside deep space bounds for > 900 frames)
    const level = createBaseLevel();
    const baseProps = {
      gameMode: 'puzzle',
      gameStatus: 'idle',
      turnOwner: 'player',
      roundCompleted: false,
      angle: 0,
      power: 10,
      level,
      gravityG: 400,
      simSpeedScale: 0.01,
      enableEnemyShip: false,
      dispatch,
      updateCameraTarget,
      handleNewLevel,
    };

    const { getApi, rerender } = mountLoop(baseProps);

    act(() => {
      getApi().handleLaunch();
    });

    rerender({ ...baseProps, gameStatus: 'flying' });

    act(() => {
      let t = 0;
      for (let i = 0; i <= MAX_PLAYER_FRAMES + 2; i++) {
        if (rafQueue.size === 0) break;
        stepRaf(t);
        t += 16;
      }
    });

    const endCall = dispatch.mock.calls.find(([a]) => a.type === 'END_SHOT');
    expect(endCall).toBeDefined();
    expect(endCall[0].status).toBe('timeout');
    expect(emitted).toEqual([{ ev: 'TIMEOUT', p: { shooter: 'player' } }]);
  });

  it('maintains fixed-timestep accumulator parity between 30Hz and 120Hz rAF cadence', () => {
    const dispatch30 = vi.fn();
    const dispatch120 = vi.fn();
    const level = createBaseLevel({ target: { x: 2000, y: 300, radius: 24 } });

    const makeProps = (dispatch) => ({
      gameMode: 'puzzle',
      gameStatus: 'idle',
      turnOwner: 'player',
      roundCompleted: false,
      angle: 0,
      power: 40,
      level,
      gravityG: 400,
      simSpeedScale: 1.0,
      enableEnemyShip: false,
      dispatch,
      updateCameraTarget: vi.fn(),
      handleNewLevel: vi.fn(),
    });

    // Run 30Hz (32ms steps => 2 physics substeps per rAF) for 160ms after initial frame
    const p30 = makeProps(dispatch30);
    const m30 = mountLoop(p30);
    act(() => m30.getApi().handleLaunch());
    m30.rerender({ ...p30, gameStatus: 'flying' });
    act(() => {
      stepRaf(0); // 1 substep
      for (let t = 32; t <= 160; t += 32) {
        stepRaf(t); // 2 substeps each (10 more)
      }
    });
    const updates30 = dispatch30.mock.calls.filter(([a]) => a.type === 'UPDATE_PROJECTILE');

    // Run 120Hz (8ms steps => 1 physics substep every 16ms) for same 160ms
    rafQueue.clear();
    const p120 = makeProps(dispatch120);
    const m120 = mountLoop(p120);
    act(() => m120.getApi().handleLaunch());
    m120.rerender({ ...p120, gameStatus: 'flying' });
    act(() => {
      stepRaf(0); // 1 substep
      for (let t = 8; t <= 160; t += 8) {
        stepRaf(t);
      }
    });
    const updates120 = dispatch120.mock.calls.filter(([a]) => a.type === 'UPDATE_PROJECTILE');

    expect(updates30).toHaveLength(11);
    expect(updates120).toHaveLength(11);
    expect(updates30.at(-1)[0].pos.x).toBeCloseTo(updates120.at(-1)[0].pos.x, 8);
    expect(updates30.at(-1)[0].pos.y).toBeCloseTo(updates120.at(-1)[0].pos.y, 8);
  });

  it('cleans up pending 850ms enemy timer and rAF on handleStopFlight and unmount', () => {
    vi.useFakeTimers();
    const dispatch = vi.fn();
    const level = createBaseLevel({
      enemyShip: { id: 'enemy_1', x: 750, y: 200, radius: 20, status: 'active' },
    });
    const props = {
      gameMode: 'puzzle',
      gameStatus: 'idle',
      turnOwner: 'player',
      roundCompleted: false,
      angle: 0,
      power: 50,
      level,
      gravityG: 400,
      simSpeedScale: 1.0,
      enableEnemyShip: true,
      dispatch,
      updateCameraTarget: vi.fn(),
      handleNewLevel: vi.fn(),
    };

    const { getApi, rerender } = mountLoop(props);

    act(() => {
      getApi().triggerEnemyTurn();
    });
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'START_ENEMY_TURN' }));

    rerender({ ...props, gameStatus: 'enemy_aiming' });

    act(() => {
      getApi().handleStopFlight();
    });
    expect(dispatch).toHaveBeenCalledWith({ type: 'END_ENEMY_SHOT', status: 'idle' });

    // Advance past 850ms — enemy flight MUST NOT start after cancellation
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    const startedFlight = dispatch.mock.calls.some(([a]) => a.type === 'START_ENEMY_FLIGHT');
    expect(startedFlight).toBe(false);

    // Also verify unmount cancels a newly scheduled enemy timeout
    act(() => {
      getApi().triggerEnemyTurn();
    });
    act(() => {
      root.unmount();
    });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    const startedAfterUnmount = dispatch.mock.calls.some(([a]) => a.type === 'START_ENEMY_FLIGHT');
    expect(startedAfterUnmount).toBe(false);
  });

  it('dispatches REMATCH_DUEL on handleLaunch when roundCompleted in Duel mode', () => {
    const dispatch = vi.fn();
    const handleNewLevel = vi.fn();
    const level = createBaseLevel({
      generationMode: 'duel',
      enemyShip: { id: 'enemy_1', x: 800, y: 300, radius: 20, status: 'active' },
    });

    const { getApi } = mountLoop({
      gameMode: 'duel',
      gameStatus: 'p1_win',
      turnOwner: 'player2',
      roundCompleted: true,
      angle: 205,
      power: 55,
      level,
      gravityG: 400,
      simSpeedScale: 1.0,
      enableEnemyShip: true,
      dispatch,
      updateCameraTarget: vi.fn(),
      handleNewLevel,
    });

    act(() => {
      getApi().handleLaunch();
    });

    expect(dispatch).toHaveBeenCalledWith({ type: 'REMATCH_DUEL' });
    expect(handleNewLevel).not.toHaveBeenCalled();
  });

  it('emits distinct VICTORY vs CRASH/BLACK_HOLE/phenomena events and drives bindGameAudioEvents safely', () => {
    const eventsLog = [];
    for (const ev of ['VICTORY', 'CRASH', 'BLACK_HOLE', 'WORMHOLE', 'BOOSTER', 'SHIELD_BOUNCE', 'SNAP', 'POP']) {
      gameEvents.on(ev, () => eventsLog.push(ev));
    }

    // Mock AudioContext to verify bindGameAudioEvents routes cues cleanly in JSDOM
    const oscStart = vi.fn();
    const oscStop = vi.fn();
    const mockCtx = {
      currentTime: 0,
      state: 'running',
      destination: {},
      createOscillator: () => ({
        type: 'sine',
        frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
        connect: vi.fn(),
        start: oscStart,
        stop: oscStop,
      }),
      createGain: () => ({
        gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
        connect: vi.fn(),
      }),
    };
    const origAudioCtx = window.AudioContext;
    window.AudioContext = function MockAudioContext() {
      return mockCtx;
    };
    const unbindAudio = bindGameAudioEvents(gameEvents, true);

    const dispatch = vi.fn();
    // Place booster + target directly ahead of ship
    const winLevel = createBaseLevel({
      ship: { x: 100, y: 300 },
      target: { x: 145, y: 300, radius: 24 },
      boosters: [{ id: 'b1', x: 100, y: 300, radius: 20, boostMult: 1.2 }],
    });
    const winProps = {
      gameMode: 'puzzle',
      gameStatus: 'idle',
      turnOwner: 'player',
      roundCompleted: false,
      angle: 0,
      power: 50,
      level: winLevel,
      gravityG: 400,
      simSpeedScale: 1.0,
      enableEnemyShip: false,
      dispatch,
      updateCameraTarget: vi.fn(),
      handleNewLevel: vi.fn(),
    };

    const { getApi, rerender } = mountLoop(winProps);
    act(() => getApi().handleLaunch());
    rerender({ ...winProps, gameStatus: 'flying' });
    act(() => {
      for (let i = 0; i < 15 && rafQueue.size > 0; i++) {
        stepRaf(i * 16);
      }
    });

    expect(eventsLog).toContain('POP');
    expect(eventsLog).toContain('BOOSTER');
    expect(eventsLog).toContain('VICTORY');
    expect(eventsLog).not.toContain('SNAP');
    expect(eventsLog).not.toContain('CRASH');

    // Now test planet crash emits CRASH (and not VICTORY or SNAP)
    eventsLog.length = 0;
    const crashLevel = createBaseLevel({
      ship: { x: 100, y: 300 },
      target: { x: 700, y: 300, radius: 24 },
      planets: [{ id: 1, x: 120, y: 300, radius: 25, mass: 10, name: 'Blocker' }],
    });
    const crashProps = { ...winProps, level: crashLevel, gameStatus: 'idle' };
    rerender(crashProps);
    act(() => getApi().handleLaunch());
    rerender({ ...crashProps, gameStatus: 'flying' });
    act(() => {
      for (let i = 0; i < 10 && rafQueue.size > 0; i++) {
        stepRaf(i * 16);
      }
    });

    expect(eventsLog).toContain('CRASH');
    expect(eventsLog).not.toContain('VICTORY');
    expect(oscStart).toHaveBeenCalled();

    unbindAudio();
    window.AudioContext = origAudioCtx;
  });

  it('resists NaN and Infinity timestamps without poisoning the player loop accumulator', () => {
    const dispatch = vi.fn();
    const level = createBaseLevel({ target: { x: 5000, y: 300, radius: 24 } });
    const baseProps = {
      gameMode: 'puzzle',
      gameStatus: 'idle',
      turnOwner: 'player',
      roundCompleted: false,
      angle: 0,
      power: 40,
      level,
      gravityG: 400,
      simSpeedScale: 1.0,
      enableEnemyShip: false,
      dispatch,
      updateCameraTarget: vi.fn(),
      handleNewLevel: vi.fn(),
    };

    const { getApi, rerender } = mountLoop(baseProps);
    act(() => getApi().handleLaunch());
    rerender({ ...baseProps, gameStatus: 'flying' });

    act(() => {
      stepRaf(0);
      stepRaf(Number.NaN);
      stepRaf(Number.POSITIVE_INFINITY);
      stepRaf(32);
      stepRaf(48);
    });

    const updates = dispatch.mock.calls.filter(([a]) => a.type === 'UPDATE_PROJECTILE');
    expect(updates).toHaveLength(6); // 1 at 0, 1 at NaN, 1 at Infinity, 2 at 32 (lastTimestamp stayed 0), 1 at 48
    for (const [action] of updates) {
      expect(Number.isFinite(action.pos.x)).toBe(true);
      expect(Number.isFinite(action.pos.y)).toBe(true);
    }

    // Also test leading NaN timestamp on fresh flight
    const dispatchLead = vi.fn();
    const leadProps = { ...baseProps, dispatch: dispatchLead, gameStatus: 'idle' };
    rerender(leadProps);
    act(() => getApi().handleLaunch());
    rerender({ ...leadProps, gameStatus: 'flying' });
    act(() => {
      stepRaf(Number.NaN);
      stepRaf(16);
      stepRaf(32);
    });
    const leadUpdates = dispatchLead.mock.calls.filter(([a]) => a.type === 'UPDATE_PROJECTILE');
    expect(leadUpdates).toHaveLength(3);
    for (const [action] of leadUpdates) {
      expect(Number.isFinite(action.pos.x)).toBe(true);
      expect(Number.isFinite(action.pos.y)).toBe(true);
    }
  });

  it('guards enemyLoop against NaN timestamps and cancels same-tick queued rAF callbacks', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const dispatch = vi.fn();
    const level = createBaseLevel({
      ship: { x: 100, y: 300 },
      target: { x: 700, y: 300, radius: 24 },
      enemyShip: { id: 'enemy_1', x: 750, y: 200, radius: 20, status: 'active' },
    });
    const props = {
      gameMode: 'puzzle',
      gameStatus: 'idle',
      turnOwner: 'player',
      roundCompleted: false,
      angle: 0,
      power: 50,
      level,
      gravityG: 400,
      simSpeedScale: 1.0,
      enableEnemyShip: true,
      dispatch,
      updateCameraTarget: vi.fn(),
      handleNewLevel: vi.fn(),
    };

    const { getApi, rerender } = mountLoop(props);
    act(() => {
      getApi().triggerEnemyTurn();
    });
    act(() => {
      vi.advanceTimersByTime(850);
    });

    rerender({ ...props, gameStatus: 'enemy_flying' });

    act(() => {
      stepRaf(0);
      stepRaf(Number.NaN);
      stepRaf(32);
      stepRaf(48);
    });

    const enemyUpdates = dispatch.mock.calls.filter(([a]) => a.type === 'UPDATE_ENEMY_PROJECTILE');
    expect(enemyUpdates).toHaveLength(5);
    for (const [action] of enemyUpdates) {
      expect(Number.isFinite(action.pos.x)).toBe(true);
      expect(Number.isFinite(action.pos.y)).toBe(true);
    }

    // Snapshot already-queued same-tick callback before cancelling via handleStopFlight
    const snapshottedCallback = [...rafQueue.values()][0];
    expect(typeof snapshottedCallback).toBe('function');

    act(() => {
      getApi().handleStopFlight();
    });
    dispatch.mockClear();

    act(() => {
      snapshottedCallback(64);
    });

    const staleUpdates = dispatch.mock.calls.filter(([a]) => a.type === 'UPDATE_ENEMY_PROJECTILE');
    expect(staleUpdates).toHaveLength(0);
    expect(rafQueue.size).toBe(0);
  });

  it('catches rejected audioCtx.resume() promises with zero unhandledRejection events', async () => {
    const origAudioCtx = window.AudioContext;
    const unhandled = [];
    const onUnhandled = (reason) => {
      unhandled.push(reason);
    };
    process.on('unhandledRejection', onUnhandled);

    try {
      vi.resetModules();
      window.AudioContext = function MockSuspendedAudioContext() {
        return {
          currentTime: 0,
          state: 'suspended',
          destination: {},
          resume: () => Promise.reject(new Error('NotAllowedError')),
          createOscillator: () => ({
            type: 'sine',
            frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
            connect: vi.fn(),
            start: vi.fn(),
            stop: vi.fn(),
          }),
          createGain: () => ({
            gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
            connect: vi.fn(),
          }),
        };
      };

      const { playPopSound } = await import('../utils/audio');
      playPopSound(true);
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(unhandled).toHaveLength(0);
    } finally {
      process.off('unhandledRejection', onUnhandled);
      window.AudioContext = origAudioCtx;
    }
  });
});
