import { useEffect, useRef, useCallback } from 'react';
import { updateProjectilePhysics, checkCollisions } from '../../utils/physics';
import { calculateSmartEnemyAim } from '../ai/enemyAISolver';
import { gameEvents } from '../../utils/EventBus';

export const FIXED_DT = 0.016;
export const MAX_PLAYER_FRAMES = 900;
export const MAX_ENEMY_FRAMES = 500;
const MAX_FRAME_DELTA = 0.1;

/**
 * Dedicated Game Loop & Animation Hook for Space Slingshot (2D)
 */
export function useGameLoop({
  gameMode,
  gameStatus,
  turnOwner,
  roundCompleted,
  angle,
  power,
  level,
  gravityG,
  simSpeedScale,
  enableEnemyShip,
  dispatch,
  updateCameraTarget,
  handleNewLevel,
}) {
  const animRef = useRef(null);
  const enemyAnimRef = useRef(null);
  const enemyTimeoutRef = useRef(null);
  const enemySessionRef = useRef(0);

  const levelRef = useRef(level);
  levelRef.current = level;

  const posRef = useRef({ x: 0, y: 0 });
  const velRef = useRef({ x: 0, y: 0 });
  const localTrailRef = useRef([]);
  const warpCooldownRef = useRef(0);

  const enemyPosRef = useRef({ x: 0, y: 0 });
  const enemyVelRef = useRef({ x: 0, y: 0 });
  const enemyWarpCooldownRef = useRef(0);

  const { ship = { x: 0, y: 0 }, enemyShip } = level;

  const clearEnemyTimers = useCallback(() => {
    enemySessionRef.current += 1;
    if (enemyTimeoutRef.current !== null) {
      clearTimeout(enemyTimeoutRef.current);
      enemyTimeoutRef.current = null;
    }
    if (enemyAnimRef.current !== null) {
      cancelAnimationFrame(enemyAnimRef.current);
      enemyAnimRef.current = null;
    }
  }, []);

  // Trigger Enemy Counter-Attack Turn
  const triggerEnemyTurn = useCallback(() => {
    if (!enemyShip || enemyShip.status !== 'active') return;

    const currentLvl = levelRef.current;
    const aimResult = calculateSmartEnemyAim(enemyShip, ship, currentLvl, gravityG);

    if (!aimResult) return;

    clearEnemyTimers();
    const sessionId = enemySessionRef.current;
    dispatch({ type: 'START_ENEMY_TURN', aimInfo: aimResult });

    enemyTimeoutRef.current = setTimeout(() => {
      enemyTimeoutRef.current = null;
      if (enemySessionRef.current !== sessionId) return;

      const activeAtStart = levelRef.current;
      if (
        activeAtStart !== currentLvl ||
        !activeAtStart?.enemyShip ||
        activeAtStart.enemyShip.status !== 'active'
      ) {
        return;
      }

      gameEvents.emit('POP');
      dispatch({ type: 'START_ENEMY_FLIGHT' });

      enemyPosRef.current = { x: enemyShip.x, y: enemyShip.y };
      enemyVelRef.current = aimResult.initialVel;
      enemyWarpCooldownRef.current = 0;
      const enemyBoostedIds = new Set();
      let enemyFrameCount = 0;
      let lastTimestamp = null;
      let accumulator = 0;

      const enemyLoop = (timestamp) => {
        if (enemySessionRef.current !== sessionId) return;

        let frameDeltaSec;
        if (!Number.isFinite(timestamp)) {
          frameDeltaSec = FIXED_DT;
        } else if (!Number.isFinite(lastTimestamp)) {
          lastTimestamp = timestamp;
          frameDeltaSec = FIXED_DT;
        } else {
          frameDeltaSec = Math.min(
            MAX_FRAME_DELTA,
            Math.max(0, (timestamp - lastTimestamp) / 1000)
          );
          lastTimestamp = timestamp;
        }

        accumulator += frameDeltaSec;

        while (accumulator >= FIXED_DT) {
          if (enemySessionRef.current !== sessionId) return;
          accumulator -= FIXED_DT;
          enemyFrameCount++;
          if (enemyFrameCount > MAX_ENEMY_FRAMES) {
            enemyAnimRef.current = null;
            gameEvents.emit('TIMEOUT', { shooter: 'enemy' });
            dispatch({ type: 'END_ENEMY_SHOT', status: 'idle' });
            updateCameraTarget(null);
            return;
          }

          const activeLvl = levelRef.current;
          const result = updateProjectilePhysics(
            enemyPosRef.current,
            enemyVelRef.current,
            activeLvl,
            FIXED_DT,
            gravityG,
            simSpeedScale,
            enemyWarpCooldownRef.current,
            enemyBoostedIds
          );

          if (result.warped) {
            gameEvents.emit('WORMHOLE');
          }
          if (result.boosted) {
            gameEvents.emit('BOOSTER');
          }

          enemyPosRef.current = result.pos;
          enemyVelRef.current = result.vel;
          enemyWarpCooldownRef.current = result.warpCooldown;

          dispatch({
            type: 'UPDATE_ENEMY_PROJECTILE',
            pos: result.pos,
            vel: result.vel,
          });

          updateCameraTarget(result.pos);

          const collision = checkCollisions(result.pos, result.vel, activeLvl, 'enemy', 960, 600);

          if (collision.type === 'hit_player') {
            enemyAnimRef.current = null;
            gameEvents.emit('CRASH', { reason: 'hit_player' });
            dispatch({ type: 'END_ENEMY_SHOT', status: 'hit_player' });
            updateCameraTarget(null);
            return;
          }

          if (collision.type === 'shield_bounce') {
            enemyVelRef.current = collision.reflectedVel;
            gameEvents.emit('SHIELD_BOUNCE');
          }

          if (
            collision.type === 'planet' ||
            collision.type === 'black_hole' ||
            collision.type === 'out_of_bounds'
          ) {
            enemyAnimRef.current = null;
            dispatch({ type: 'END_ENEMY_SHOT', status: 'idle' });
            updateCameraTarget(null);
            return;
          }
        }

        if (enemySessionRef.current === sessionId) {
          enemyAnimRef.current = requestAnimationFrame(enemyLoop);
        }
      };

      if (enemySessionRef.current === sessionId) {
        enemyAnimRef.current = requestAnimationFrame(enemyLoop);
      }
    }, 850);
  }, [enemyShip, ship, gravityG, simSpeedScale, updateCameraTarget, dispatch, clearEnemyTimers]);

  // Finalize shot and trigger enemy turn if single player vs AI
  const finalizeShot = useCallback(
    (status, finalTrail) => {
      updateCameraTarget(null);
      const isDuel = gameMode
        ? gameMode === 'duel'
        : (levelRef.current?.generationMode === 'duel' ||
            turnOwner === 'player1' ||
            turnOwner === 'player2');
      dispatch({ type: 'END_SHOT', status, finalTrail, shooter: turnOwner });

      const currentLvl = levelRef.current;
      if (
        !isDuel &&
        status !== 'hit_target' &&
        status !== 'hit_enemy' &&
        enableEnemyShip &&
        currentLvl.enemyShip &&
        currentLvl.enemyShip.status === 'active'
      ) {
        triggerEnemyTurn();
      }
    },
    [gameMode, enableEnemyShip, triggerEnemyTurn, updateCameraTarget, dispatch, turnOwner]
  );

  // Manually stop active flight
  const handleStopFlight = useCallback(() => {
    if (animRef.current !== null) {
      cancelAnimationFrame(animRef.current);
      animRef.current = null;
    }
    clearEnemyTimers();

    updateCameraTarget(null);

    if (gameStatus === 'flying') {
      finalizeShot('stopped', localTrailRef.current);
    } else if (gameStatus === 'enemy_flying' || gameStatus === 'enemy_aiming') {
      dispatch({ type: 'END_ENEMY_SHOT', status: 'idle' });
    }
  }, [gameStatus, finalizeShot, updateCameraTarget, dispatch, clearEnemyTimers]);

  // Launch projectile (for P1, P2, or single player)
  const handleLaunch = useCallback(() => {
    const isSimulating = gameStatus === 'flying' || gameStatus === 'enemy_flying';
    const isAllowedTurn = turnOwner === 'player' || turnOwner === 'player1' || turnOwner === 'player2';
    if (isSimulating) return;

    if (roundCompleted) {
      const isDuel = gameMode
        ? gameMode === 'duel'
        : (levelRef.current?.generationMode === 'duel' ||
            turnOwner === 'player1' ||
            turnOwner === 'player2');
      if (isDuel) {
        updateCameraTarget(null);
        dispatch({ type: 'REMATCH_DUEL' });
      } else {
        handleNewLevel();
      }
      return;
    }

    if (!isAllowedTurn) return;

    gameEvents.emit('POP');

    const rad = (angle * Math.PI) / 180;
    const vx = (power / 4.8) * Math.cos(rad);
    const vy = (power / 4.8) * Math.sin(rad);

    const initialVel = { x: vx, y: vy };
    const startPos = turnOwner === 'player2' && enemyShip ? { x: enemyShip.x, y: enemyShip.y } : { x: ship.x, y: ship.y };

    posRef.current = startPos;
    velRef.current = initialVel;
    localTrailRef.current = [startPos];
    warpCooldownRef.current = 0;

    dispatch({ type: 'LAUNCH_PLAYER', pos: startPos, vel: initialVel, turnOwner });
  }, [
    gameMode,
    gameStatus,
    turnOwner,
    roundCompleted,
    angle,
    power,
    ship,
    enemyShip,
    handleNewLevel,
    updateCameraTarget,
    dispatch,
  ]);

  // Clean up active loops & pending enemy timers when level changes
  useEffect(() => {
    if (animRef.current !== null) {
      cancelAnimationFrame(animRef.current);
      animRef.current = null;
    }
    clearEnemyTimers();
  }, [level, clearEnemyTimers]);

  // Clean up all animation frames & timers on unmount
  useEffect(() => {
    return () => {
      if (animRef.current !== null) {
        cancelAnimationFrame(animRef.current);
        animRef.current = null;
      }
      clearEnemyTimers();
    };
  }, [clearEnemyTimers]);

  // Physics Animation Loop
  useEffect(() => {
    if (gameStatus !== 'flying') return;

    const boostedBoosterIds = new Set();
    let frameCount = 0;
    let lastTimestamp = null;
    let accumulator = 0;
    let cancelled = false;

    const loop = (timestamp) => {
      if (cancelled) return;

      let frameDeltaSec;
      if (!Number.isFinite(timestamp)) {
        frameDeltaSec = FIXED_DT;
      } else if (!Number.isFinite(lastTimestamp)) {
        lastTimestamp = timestamp;
        frameDeltaSec = FIXED_DT;
      } else {
        frameDeltaSec = Math.min(
          MAX_FRAME_DELTA,
          Math.max(0, (timestamp - lastTimestamp) / 1000)
        );
        lastTimestamp = timestamp;
      }

      accumulator += frameDeltaSec;

      while (accumulator >= FIXED_DT) {
        accumulator -= FIXED_DT;
        frameCount += 1;

        if (frameCount > MAX_PLAYER_FRAMES) {
          animRef.current = null;
          gameEvents.emit('TIMEOUT', { shooter: turnOwner });
          finalizeShot('timeout', localTrailRef.current);
          return;
        }

        const activeLvl = levelRef.current;
        const result = updateProjectilePhysics(
          posRef.current,
          velRef.current,
          activeLvl,
          FIXED_DT,
          gravityG,
          simSpeedScale,
          warpCooldownRef.current,
          boostedBoosterIds
        );

        if (result.warped) {
          gameEvents.emit('WORMHOLE');
        }
        if (result.boosted) {
          gameEvents.emit('BOOSTER');
        }

        posRef.current = result.pos;
        velRef.current = result.vel;
        warpCooldownRef.current = result.warpCooldown;

        dispatch({
          type: 'UPDATE_PROJECTILE',
          pos: result.pos,
          vel: result.vel,
          accel: result.accel,
        });

        const pt = { x: result.pos.x, y: result.pos.y };
        localTrailRef.current.push(pt);
        updateCameraTarget(result.pos);

        const collision = checkCollisions(result.pos, result.vel, activeLvl, turnOwner, 960, 600);

        if (collision.type === 'target') {
          animRef.current = null;
          gameEvents.emit('VICTORY', { outcome: 'target', shooter: turnOwner });
          finalizeShot('hit_target', localTrailRef.current);
          return;
        }

        if (collision.type === 'hit_enemy' || collision.type === 'hit_p2') {
          animRef.current = null;
          gameEvents.emit('VICTORY', { outcome: collision.type, shooter: turnOwner });
          finalizeShot(collision.type, localTrailRef.current);
          return;
        }

        if (collision.type === 'hit_player' || collision.type === 'hit_p1') {
          animRef.current = null;
          gameEvents.emit('VICTORY', { outcome: collision.type, shooter: turnOwner });
          finalizeShot(collision.type, localTrailRef.current);
          return;
        }

        if (collision.type === 'black_hole') {
          animRef.current = null;
          gameEvents.emit('BLACK_HOLE');
          finalizeShot('black_hole', localTrailRef.current);
          return;
        }

        if (collision.type === 'shield_bounce') {
          velRef.current = collision.reflectedVel;
          gameEvents.emit('SHIELD_BOUNCE');
        }

        if (collision.type === 'planet') {
          animRef.current = null;
          gameEvents.emit('CRASH', { reason: 'planet', name: collision.name });
          finalizeShot('hit_planet', localTrailRef.current);
          return;
        }

        if (collision.type === 'out_of_bounds') {
          animRef.current = null;
          finalizeShot('out_of_bounds', localTrailRef.current);
          return;
        }
      }

      if (!cancelled) {
        animRef.current = requestAnimationFrame(loop);
      }
    };

    animRef.current = requestAnimationFrame(loop);

    return () => {
      cancelled = true;
      if (animRef.current !== null) {
        cancelAnimationFrame(animRef.current);
        animRef.current = null;
      }
    };
  }, [gameStatus, gravityG, simSpeedScale, finalizeShot, updateCameraTarget, dispatch, turnOwner]);

  return {
    handleLaunch,
    handleStopFlight,
    triggerEnemyTurn,
    posRef,
    velRef,
    animRef,
    enemyAnimRef,
  };
}
