import { useEffect, useCallback, useRef } from 'react';

function tryGetSVGCoordinates(svg, e) {
  if (
    !svg ||
    !e ||
    typeof svg.createSVGPoint !== 'function' ||
    typeof svg.getScreenCTM !== 'function'
  ) {
    return null;
  }
  const ctm = svg.getScreenCTM();
  if (!ctm || typeof ctm.inverse !== 'function') return null;
  try {
    const inv = ctm.inverse();
    const pt = svg.createSVGPoint();
    pt.x = e.clientX ?? 0;
    pt.y = e.clientY ?? 0;
    const transformed = pt.matrixTransform(inv);
    if (!transformed || !Number.isFinite(transformed.x) || !Number.isFinite(transformed.y)) {
      return null;
    }
    return transformed;
  } catch {
    return null;
  }
}

/**
 * Converts screen pointer event to SVG viewBox coordinates
 * @param {SVGSVGElement|null} svg 
 * @param {PointerEvent|MouseEvent} e 
 * @returns {{x: number, y: number}}
 */
export function getSVGCoordinates(svg, e) {
  return tryGetSVGCoordinates(svg, e) ?? { x: 0, y: 0 };
}

/**
 * Calculates launch angle (degrees) and power (10 to 60) from pointer position relative to ship
 * @param {{x: number, y: number}} coords 
 * @param {{x: number, y: number}} ship 
 * @returns {{angle: number, power: number}}
 */
export function calculateAimFromPointer(coords, ship) {
  const sx = ship?.x ?? 0;
  const sy = ship?.y ?? 0;
  const dx = coords.x - sx;
  const dy = coords.y - sy;

  const rad = Math.atan2(dy, dx);
  const angle = Math.round(((rad * 180) / Math.PI + 360) % 360);

  const dist = Math.hypot(dx, dy);
  const power = Math.max(10, Math.min(60, Math.round(dist / 1.7)));

  return { angle, power };
}

/**
 * Input handling hook for Space Slingshot (Pointer dragging & Keyboard hotkeys)
 */
export function useGameInput({
  svgRef,
  ship,
  enemyShip,
  isSimulating,
  turnOwner,
  gameMode,
  roundCompleted,
  gameStatus,
  angle,
  power,
  isDraggingAim,
  dispatch,
  handleLaunch,
  handleStopFlight,
  handleNewLevel,
}) {
  const isHumanTurn = turnOwner === 'player' || turnOwner === 'player1' || turnOwner === 'player2';
  const activeShip = (turnOwner === 'player2' && enemyShip) ? enemyShip : ship;
  const isDraggingRef = useRef(false);

  useEffect(() => {
    if (isSimulating || !isHumanTurn || roundCompleted) {
      isDraggingRef.current = false;
    }
  }, [isSimulating, isHumanTurn, roundCompleted]);

  const updateAimFromPointer = useCallback(
    (e) => {
      if (isSimulating || !isHumanTurn || roundCompleted) return;
      const svg = svgRef?.current;
      const coords = tryGetSVGCoordinates(svg, e);
      if (!coords) return;
      const aim = calculateAimFromPointer(coords, activeShip);
      dispatch({ type: 'SET_AIM', angle: aim.angle, power: aim.power });
    },
    [svgRef, activeShip, isSimulating, isHumanTurn, roundCompleted, dispatch]
  );

  const handlePointerDown = useCallback(
    (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      if (isSimulating || !isHumanTurn || roundCompleted || isDraggingRef.current) return;
      isDraggingRef.current = true;
      dispatch({ type: 'SET_IS_DRAGGING_AIM', value: true });
      if (e.target && typeof e.target.setPointerCapture === 'function' && e.pointerId !== undefined) {
        try {
          e.target.setPointerCapture(e.pointerId);
        } catch {
          // Ignore environments where pointer capture is unavailable
        }
      }
      updateAimFromPointer(e);
    },
    [isSimulating, isHumanTurn, roundCompleted, dispatch, updateAimFromPointer]
  );

  const handlePointerMove = useCallback(
    (e) => {
      if ((isDraggingAim || isDraggingRef.current) && !isSimulating && isHumanTurn && !roundCompleted) {
        updateAimFromPointer(e);
      }
    },
    [isDraggingAim, isSimulating, isHumanTurn, roundCompleted, updateAimFromPointer]
  );

  const handlePointerUp = useCallback(
    (e) => {
      if (isDraggingAim || isDraggingRef.current) {
        isDraggingRef.current = false;
        if (e?.target && typeof e.target.releasePointerCapture === 'function' && e.pointerId !== undefined) {
          try {
            e.target.releasePointerCapture(e.pointerId);
          } catch {
            // Ignore pointer capture release errors
          }
        }
        dispatch({ type: 'SET_IS_DRAGGING_AIM', value: false });
      }
    },
    [isDraggingAim, dispatch]
  );

  // Global pointerup/pointercancel safety net while dragging
  useEffect(() => {
    if (!isDraggingAim) return;
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [isDraggingAim, handlePointerUp]);

  // Keyboard Navigation & Hotkeys
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (
        e.target &&
        (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT')
      ) {
        return;
      }

      if (e.code === 'Space' || e.key === ' ') {
        if (e.target && e.target.tagName === 'BUTTON') {
          e.target.blur();
        }
        e.preventDefault();
        if (roundCompleted) {
          const isDuel = gameMode
            ? gameMode === 'duel'
            : (turnOwner === 'player1' || turnOwner === 'player2');
          if (isDuel) {
            dispatch({ type: 'REMATCH_DUEL' });
          } else {
            handleNewLevel();
          }
        } else if (isSimulating || gameStatus === 'enemy_flying') {
          handleStopFlight();
        } else if (isHumanTurn) {
          handleLaunch();
        }
        return;
      }

      if (isSimulating || !isHumanTurn || roundCompleted) return;

      const step = e.shiftKey ? 5 : 1;

      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        e.preventDefault();
        dispatch({ type: 'SET_AIM', angle: (angle - step + 360) % 360 });
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        e.preventDefault();
        dispatch({ type: 'SET_AIM', angle: (angle + step) % 360 });
      } else if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        dispatch({ type: 'SET_AIM', power: Math.min(60, power + step) });
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        dispatch({ type: 'SET_AIM', power: Math.max(10, power - step) });
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    handleLaunch,
    isSimulating,
    gameStatus,
    gameMode,
    isHumanTurn,
    turnOwner,
    roundCompleted,
    handleNewLevel,
    handleStopFlight,
    angle,
    power,
    dispatch,
  ]);

  return {
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    handlePointerCancel: handlePointerUp,
  };
}
