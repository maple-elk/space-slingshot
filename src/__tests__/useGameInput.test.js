import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  calculateAimFromPointer,
  getSVGCoordinates,
  useGameInput,
} from '../game/input/useGameInput';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

describe('Game Input Utilities', () => {
  it('calculateAimFromPointer computes angle 0 deg for straight right pointer', () => {
    const ship = { x: 100, y: 300 };
    const coords = { x: 270, y: 300 };
    const aim = calculateAimFromPointer(coords, ship);

    expect(aim.angle).toBe(0);
    expect(aim.power).toBe(60); // 170 / 1.7 = 100 capped to max 60
  });

  it('calculateAimFromPointer computes angle 90 deg for straight down pointer', () => {
    const ship = { x: 100, y: 300 };
    const coords = { x: 100, y: 385 };
    const aim = calculateAimFromPointer(coords, ship);

    expect(aim.angle).toBe(90);
    expect(aim.power).toBe(50); // 85 / 1.7 = 50
  });

  it('clamps power between 10 and 60', () => {
    const ship = { x: 100, y: 300 };

    const minAim = calculateAimFromPointer({ x: 101, y: 300 }, ship);
    expect(minAim.power).toBe(10);

    const maxAim = calculateAimFromPointer({ x: 1000, y: 300 }, ship);
    expect(maxAim.power).toBe(60);
  });

  it('getSVGCoordinates returns (0, 0) safely if svg element, getScreenCTM is null, or CTM inverse throws', () => {
    expect(getSVGCoordinates(null, { clientX: 100, clientY: 200 })).toEqual({ x: 0, y: 0 });
    expect(
      getSVGCoordinates(
        { createSVGPoint: () => ({ x: 0, y: 0 }), getScreenCTM: () => null },
        { clientX: 100, clientY: 200 }
      )
    ).toEqual({ x: 0, y: 0 });
    expect(
      getSVGCoordinates(
        {
          createSVGPoint: () => ({ x: 0, y: 0, matrixTransform: () => ({ x: 0, y: 0 }) }),
          getScreenCTM: () => ({
            inverse: () => {
              throw new Error('InvalidStateError: matrix is not invertible');
            },
          }),
        },
        { clientX: 100, clientY: 200 }
      )
    ).toEqual({ x: 0, y: 0 });
  });
});

describe('useGameInput Hook Interactions', () => {
  let container;
  let root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  function mountInput(initialProps) {
    let api = null;
    function Harness(props) {
      api = useGameInput(props);
      return null;
    }
    const renderProps = (props) => {
      act(() => {
        root.render(React.createElement(Harness, props));
      });
    };
    renderProps(initialProps);
    return {
      getApi: () => api,
      rerender: renderProps,
    };
  }

  function createMockSvg(hasCtm = true) {
    return {
      createSVGPoint: () => ({
        x: 0,
        y: 0,
        matrixTransform() {
          return { x: this.x, y: this.y };
        },
      }),
      getScreenCTM: () =>
        hasCtm
          ? {
              inverse: () => ({}),
            }
          : null,
    };
  }

  it('aborts pointer aim update cleanly when svg.getScreenCTM() is null', () => {
    const dispatch = vi.fn();
    const svgRef = { current: createMockSvg(false) };

    const { getApi } = mountInput({
      svgRef,
      ship: { x: 160, y: 300 },
      enemyShip: null,
      isSimulating: false,
      turnOwner: 'player',
      gameMode: 'puzzle',
      roundCompleted: false,
      gameStatus: 'idle',
      angle: 335,
      power: 55,
      isDraggingAim: false,
      dispatch,
      handleLaunch: vi.fn(),
      handleStopFlight: vi.fn(),
      handleNewLevel: vi.fn(),
    });

    act(() => {
      getApi().handlePointerDown({ button: 0, clientX: 50, clientY: 50, pointerId: 1 });
    });

    const aimCalls = dispatch.mock.calls.filter(([a]) => a.type === 'SET_AIM');
    expect(aimCalls).toHaveLength(0);
  });

  it('aborts pointer aim update cleanly when svg.getScreenCTM().inverse() throws or yields non-finite coords', () => {
    const dispatch = vi.fn();
    const throwingSvg = {
      createSVGPoint: () => ({
        x: 0,
        y: 0,
        matrixTransform() {
          return { x: this.x, y: this.y };
        },
      }),
      getScreenCTM: () => ({
        inverse: () => {
          throw new Error('InvalidStateError: matrix is not invertible');
        },
      }),
    };

    const baseProps = {
      svgRef: { current: throwingSvg },
      ship: { x: 160, y: 300 },
      enemyShip: null,
      isSimulating: false,
      turnOwner: 'player',
      gameMode: 'puzzle',
      roundCompleted: false,
      gameStatus: 'idle',
      angle: 335,
      power: 55,
      isDraggingAim: false,
      dispatch,
      handleLaunch: vi.fn(),
      handleStopFlight: vi.fn(),
      handleNewLevel: vi.fn(),
    };

    const { getApi, rerender } = mountInput(baseProps);

    act(() => {
      getApi().handlePointerDown({ button: 0, clientX: 50, clientY: 50, pointerId: 1 });
      getApi().handlePointerMove({ clientX: 120, clientY: 120 });
    });

    expect(dispatch.mock.calls.filter(([a]) => a.type === 'SET_AIM')).toHaveLength(0);

    // Non-finite matrixTransform coordinates also abort SET_AIM cleanly
    dispatch.mockClear();
    rerender({
      ...baseProps,
      svgRef: {
        current: {
          createSVGPoint: () => ({
            x: 0,
            y: 0,
            matrixTransform: () => ({ x: Number.NaN, y: Number.NaN }),
          }),
          getScreenCTM: () => ({ inverse: () => ({}) }),
        },
      },
    });

    act(() => {
      getApi().handlePointerMove({ clientX: 200, clientY: 200 });
    });

    expect(dispatch.mock.calls.filter(([a]) => a.type === 'SET_AIM')).toHaveLength(0);
  });

  it('supports pointer drag ergonomics for P1/P2, ignores secondary button, and handles window pointerup', () => {
    const dispatch = vi.fn();
    const svgRef = { current: createMockSvg(true) };
    const baseProps = {
      svgRef,
      ship: { x: 160, y: 300 },
      enemyShip: { x: 800, y: 300, radius: 20, status: 'active' },
      isSimulating: false,
      turnOwner: 'player2',
      gameMode: 'duel',
      roundCompleted: false,
      gameStatus: 'idle',
      angle: 205,
      power: 55,
      isDraggingAim: false,
      dispatch,
      handleLaunch: vi.fn(),
      handleStopFlight: vi.fn(),
      handleNewLevel: vi.fn(),
    };

    const { getApi, rerender } = mountInput(baseProps);

    // Non-primary mouse button ignored
    act(() => {
      getApi().handlePointerDown({ button: 2, clientX: 700, clientY: 300, pointerId: 1 });
    });
    expect(dispatch).not.toHaveBeenCalled();

    // Primary drag aims relative to P2 ship (800, 300) and catches setPointerCapture errors
    const targetWithBrokenCapture = {
      setPointerCapture: () => {
        throw new Error('unsupported');
      },
      releasePointerCapture: () => {
        throw new Error('unsupported');
      },
    };
    act(() => {
      getApi().handlePointerDown({
        button: 0,
        clientX: 715,
        clientY: 300,
        pointerId: 1,
        target: targetWithBrokenCapture,
      });
    });

    expect(dispatch).toHaveBeenCalledWith({ type: 'SET_IS_DRAGGING_AIM', value: true });
    expect(dispatch).toHaveBeenCalledWith({ type: 'SET_AIM', angle: 180, power: 50 });

    rerender({ ...baseProps, isDraggingAim: true });

    // Window pointerup ends drag cleanly
    act(() => {
      window.dispatchEvent(new Event('pointerup'));
    });
    expect(dispatch).toHaveBeenCalledWith({ type: 'SET_IS_DRAGGING_AIM', value: false });
  });

  it('dispatches REMATCH_DUEL on [Space] when roundCompleted in Duel vs handleNewLevel in Puzzle, and ignores INPUT keys', () => {
    const dispatch = vi.fn();
    const handleNewLevel = vi.fn();
    const baseProps = {
      svgRef: { current: null },
      ship: { x: 160, y: 300 },
      enemyShip: { x: 800, y: 300, radius: 20, status: 'active' },
      isSimulating: false,
      turnOwner: 'player2',
      gameMode: 'duel',
      roundCompleted: true,
      gameStatus: 'p1_win',
      angle: 205,
      power: 55,
      isDraggingAim: false,
      dispatch,
      handleLaunch: vi.fn(),
      handleStopFlight: vi.fn(),
      handleNewLevel,
    };

    const { rerender } = mountInput(baseProps);

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true }));
    });
    expect(dispatch).toHaveBeenCalledWith({ type: 'REMATCH_DUEL' });
    expect(handleNewLevel).not.toHaveBeenCalled();

    // Switch to Puzzle roundCompleted -> calls handleNewLevel
    rerender({ ...baseProps, gameMode: 'puzzle', turnOwner: 'player', gameStatus: 'hit_target' });
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true }));
    });
    expect(handleNewLevel).toHaveBeenCalledTimes(1);

    // Keys originating from <input> are ignored (including ArrowLeft/Space)
    dispatch.mockClear();
    rerender({ ...baseProps, roundCompleted: false, gameStatus: 'idle' });
    const input = document.createElement('input');
    document.body.appendChild(input);
    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowLeft', bubbles: true }));
      input.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true }));
    });
    expect(dispatch).not.toHaveBeenCalled();
    input.remove();
  });
});
