import { describe, it, expect } from 'vitest';
import { gameReducer, createInitialGameState } from '../game/gameReducer';

const initialGameState = createInitialGameState();

describe('Game State Reducer', () => {
  it('updates aim settings via SET_AIM', () => {
    const nextState = gameReducer(initialGameState, { type: 'SET_AIM', angle: 120, power: 75 });

    expect(nextState.angle).toBe(120);
    expect(nextState.power).toBe(75);
  });

  it('launches player projectile via LAUNCH_PLAYER', () => {
    const pos = { x: 100, y: 300 };
    const vel = { x: 10, y: -5 };

    const nextState = gameReducer(initialGameState, { type: 'LAUNCH_PLAYER', pos, vel });

    expect(nextState.gameStatus).toBe('flying');
    expect(nextState.turnOwner).toBe('player');
    expect(nextState.projectilePos).toEqual(pos);
    expect(nextState.projectileVel).toEqual(vel);
    expect(nextState.trail).toEqual([pos]);
  });

  it('ends shot on target hit: updates score, records past trail, sets victory modal flags', () => {
    const flyingState = {
      ...initialGameState,
      gameStatus: 'flying',
      trail: [{ x: 100, y: 300 }, { x: 500, y: 300 }],
      score: 50,
    };

    const nextState = gameReducer(flyingState, {
      type: 'END_SHOT',
      status: 'hit_target',
      finalTrail: flyingState.trail,
    });

    expect(nextState.gameStatus).toBe('hit_target');
    expect(nextState.score).toBe(150);
    expect(nextState.pastTrails).toHaveLength(1);
    expect(nextState.roundCompleted).toBe(true);
    expect(nextState.showEndSummary).toBe(true);
    expect(nextState.projectilePos).toBeNull();
  });

  it('ends shot on enemy hit: immutably disables enemy ship and updates score', () => {
    const activeEnemyLevel = {
      ...initialGameState.level,
      enemyShip: { id: 'enemy_1', status: 'active', x: 700, y: 300, radius: 20 },
    };
    const stateWithEnemy = {
      ...initialGameState,
      level: activeEnemyLevel,
      score: 0,
    };

    const nextState = gameReducer(stateWithEnemy, {
      type: 'END_SHOT',
      status: 'hit_enemy',
      finalTrail: [{ x: 100, y: 300 }, { x: 700, y: 300 }],
    });

    expect(nextState.level.enemyShip.status).toBe('disabled');
    expect(nextState.score).toBe(150);
  });

  it('resets level state and player aims cleanly on RESET_LEVEL', () => {
    const dirtyState = {
      ...initialGameState,
      score: 300,
      pastTrails: [{ id: 1 }],
      gameStatus: 'hit_target',
      p1Aim: { angle: 12, power: 25 },
      p2Aim: { angle: 185, power: 40 },
      angle: 12,
      power: 25,
      isDraggingAim: true,
      projectileAccel: { ax: 3, ay: -2 },
    };
    const newLevel = { ...initialGameState.level, seed: 999 };

    const resetState = gameReducer(dirtyState, { type: 'RESET_LEVEL', newLevel });

    expect(resetState.gameStatus).toBe('idle');
    expect(resetState.pastTrails).toHaveLength(0);
    expect(resetState.level.seed).toBe(999);
    expect(resetState.p1Aim).toEqual({ angle: 335, power: 55 });
    expect(resetState.p2Aim).toEqual({ angle: 205, power: 55 });
    expect(resetState.angle).toBe(335);
    expect(resetState.power).toBe(55);
    expect(resetState.isDraggingAim).toBe(false);
    expect(resetState.projectileAccel).toEqual({ ax: 0, ay: 0 });
  });

  it('dismisses end summary modal without resetting score via DISMISS_SUMMARY', () => {
    const wonState = {
      ...initialGameState,
      score: 250,
      roundCompleted: true,
      showEndSummary: true,
    };

    const nextState = gameReducer(wonState, { type: 'DISMISS_SUMMARY' });
    expect(nextState.showEndSummary).toBe(false);
    expect(nextState.roundCompleted).toBe(true);
    expect(nextState.score).toBe(250);
  });

  it('handles END_SHOT timeout cleanly in 1P and Duel mode', () => {
    const puzzleFlying = {
      ...initialGameState,
      gameMode: 'puzzle',
      gameStatus: 'flying',
      score: 100,
      trail: [{ x: 100, y: 300 }, { x: 200, y: 280 }],
    };
    const puzzleTimedOut = gameReducer(puzzleFlying, {
      type: 'END_SHOT',
      status: 'timeout',
      shooter: 'player',
      finalTrail: puzzleFlying.trail,
    });
    expect(puzzleTimedOut.gameStatus).toBe('idle');
    expect(puzzleTimedOut.roundCompleted).toBe(false);
    expect(puzzleTimedOut.score).toBe(100);
    expect(puzzleTimedOut.pastTrails.at(-1).status).toBe('timeout');

    const duelFlying = {
      ...initialGameState,
      gameMode: 'duel',
      turnOwner: 'player1',
      gameStatus: 'flying',
      p1Aim: { angle: 15, power: 45 },
      p2Aim: { angle: 205, power: 55 },
      trail: [{ x: 160, y: 300 }],
    };
    const duelTimedOut = gameReducer(duelFlying, {
      type: 'END_SHOT',
      status: 'timeout',
      shooter: 'player1',
      finalTrail: duelFlying.trail,
    });
    expect(duelTimedOut.gameStatus).toBe('idle');
    expect(duelTimedOut.turnOwner).toBe('player2');
    expect(duelTimedOut.angle).toBe(205);
    expect(duelTimedOut.power).toBe(55);
  });

  it('persists trail in pastTrails when shot is terminated early (status: stopped)', () => {
    const activeFlightState = {
      ...initialGameState,
      gameStatus: 'flying',
      trail: [{ x: 100, y: 300 }, { x: 200, y: 250 }, { x: 300, y: 220 }],
    };

    const nextState = gameReducer(activeFlightState, {
      type: 'END_SHOT',
      status: 'stopped',
    });

    expect(nextState.gameStatus).toBe('idle');
    expect(nextState.pastTrails).toHaveLength(1);
    expect(nextState.pastTrails[0].status).toBe('stopped');
    expect(nextState.pastTrails[0].points).toEqual(activeFlightState.trail);
    expect(nextState.trail).toEqual([]);
  });

  it('retains enemyTrail on END_ENEMY_SHOT if enemy ship is active', () => {
    const enemyState = {
      ...initialGameState,
      level: {
        ...initialGameState.level,
        enemyShip: { id: 'e1', status: 'active', x: 800, y: 200, radius: 20 },
      },
      enemyTrail: [{ x: 800, y: 200 }, { x: 500, y: 250 }, { x: 150, y: 300 }],
    };

    const nextState = gameReducer(enemyState, { type: 'END_ENEMY_SHOT', status: 'idle' });

    expect(nextState.enemyTrail).toEqual(enemyState.enemyTrail);
  });

  it('clears enemyTrail on END_SHOT when enemy ship is hit and disabled', () => {
    const enemyState = {
      ...initialGameState,
      level: {
        ...initialGameState.level,
        enemyShip: { id: 'e1', status: 'active', x: 800, y: 200, radius: 20 },
      },
      enemyTrail: [{ x: 800, y: 200 }, { x: 500, y: 250 }],
    };

    const nextState = gameReducer(enemyState, {
      type: 'END_SHOT',
      status: 'hit_enemy',
      finalTrail: [{ x: 100, y: 300 }, { x: 800, y: 200 }],
    });

    expect(nextState.level.enemyShip.status).toBe('disabled');
    expect(nextState.enemyTrail).toEqual([]);
  });

  it('resets projectileAccel and isDraggingAim on END_SHOT in both Puzzle and Duel modes', () => {
    const puzzleFlying = {
      ...initialGameState,
      gameMode: 'puzzle',
      gameStatus: 'flying',
      projectileAccel: { ax: 4.5, ay: -3.2 },
      isDraggingAim: true,
      trail: [{ x: 100, y: 300 }],
    };

    const puzzleEnded = gameReducer(puzzleFlying, {
      type: 'END_SHOT',
      status: 'out_of_bounds',
      shooter: 'player',
      finalTrail: puzzleFlying.trail,
    });
    expect(puzzleEnded.projectileAccel).toEqual({ ax: 0, ay: 0 });
    expect(puzzleEnded.isDraggingAim).toBe(false);

    const duelFlying = {
      ...initialGameState,
      gameMode: 'duel',
      turnOwner: 'player1',
      gameStatus: 'flying',
      projectileAccel: { ax: 4.5, ay: -3.2 },
      isDraggingAim: true,
      trail: [{ x: 160, y: 300 }],
    };

    const duelEnded = gameReducer(duelFlying, {
      type: 'END_SHOT',
      status: 'hit_planet',
      shooter: 'player1',
      finalTrail: duelFlying.trail,
    });
    expect(duelEnded.projectileAccel).toEqual({ ax: 0, ay: 0 });
    expect(duelEnded.isDraggingAim).toBe(false);
  });

  it('clears enemy flight state, projectileAccel, and isDraggingAim on REMATCH_DUEL', () => {
    const dirtyDuel = {
      ...initialGameState,
      gameMode: 'duel',
      turnOwner: 'player2',
      gameStatus: 'p1_win',
      roundCompleted: true,
      showEndSummary: true,
      p1Score: 1,
      p2Score: 2,
      projectileAccel: { ax: 2, ay: -1 },
      isDraggingAim: true,
      enemyAimInfo: { angleDeg: 180, power: 40 },
      enemyProjectilePos: { x: 400, y: 250 },
      enemyProjectileVel: { x: -5, y: 1 },
      enemyTrail: [{ x: 800, y: 300 }, { x: 400, y: 250 }],
    };

    const rematched = gameReducer(dirtyDuel, { type: 'REMATCH_DUEL' });
    expect(rematched.enemyAimInfo).toBeNull();
    expect(rematched.enemyProjectilePos).toBeNull();
    expect(rematched.enemyProjectileVel).toBeNull();
    expect(rematched.enemyTrail).toEqual([]);
    expect(rematched.projectileAccel).toEqual({ ax: 0, ay: 0 });
    expect(rematched.isDraggingAim).toBe(false);
    expect(rematched.p1Score).toBe(1);
    expect(rematched.p2Score).toBe(2);
  });
});
