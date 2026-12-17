import React, { useReducer, useEffect, useRef, useCallback, useState } from 'react';
import { generateRandomLevel, calculateIndividualGravitationalAccels, calculateGravitationalAccel } from '../utils/physics';
import { playPopSound, playSnapSound, playVictorySound } from '../utils/audio';
import { gameEvents } from '../utils/EventBus';
import { gameReducer, createInitialGameState } from '../game/gameReducer';
import { parseDeepLinkQuery, syncUrlWithState } from '../utils/deepLink';
import { useCamera } from '../game/camera/useCamera';
import { useGameInput } from '../game/input/useGameInput';
import { useGameLoop } from '../game/loop/useGameLoop';
import { SpaceCanvas } from './renderers/SpaceCanvas';
import { SlingshotTelemetryBar } from './hud/SlingshotTelemetryBar';
import { SlingshotLaunchControls } from './hud/SlingshotLaunchControls';
import { SlingshotConfigDrawer } from './hud/SlingshotConfigDrawer';
import { EndSummaryModal } from './hud/EndSummaryModal';
import { LevelGenerationModal } from './hud/LevelGenerationModal';

export default function SpaceSlingshot({
  soundEnabled = true,
  onToggleSound,
  isFullscreen = false,
  onToggleFullscreen,
}) {
  const [state, dispatch] = useReducer(gameReducer, null, () => createInitialGameState());
  const [isConfigOpen, setIsConfigOpen] = useState(() => parseDeepLinkQuery().isConfigOpen);
  const [isGeneratingLevel, setIsGeneratingLevel] = useState(false);
  const svgRef = useRef(null);

  const {
    gameMode = 'puzzle',
    p1Score = 0,
    p2Score = 0,
    angle,
    power,
    isDraggingAim,
    gameStatus,
    turnOwner,
    roundCompleted,
    level,
    projectilePos,
    projectileVel,
    projectileAccel,
    trail,
    pastTrails,
    showAllPastTrails,
    score,
    enemyAimInfo,
    enemyProjectilePos,
    enemyTrail,
    simSpeedScale,
    boardScale,
    gravityG,
    difficultyTier,
    mapGenerationMode,
    planetCount,
    massMult,
    enableBlackHoles,
    enableAsteroids,
    enableWormholes,
    enablePulsars,
    enableBoosters,
    enableShields,
    enableEnemyShip,
    showGravityGradients,
    showGravityVectors,
    showNetVector,
  } = state;

  const isSimulating = gameStatus === 'flying' || gameStatus === 'enemy_flying';

  const safeLevel = level || {
    ship: { x: 160, y: 300 },
    target: { x: 800, y: 300, radius: 24 },
    planets: [],
  };

  // Synchronize URL-serialized settings only (never on 60fps flight or aim drag ticks)
  const levelSeed = safeLevel.seed;
  const levelGenerationMode = safeLevel.generationMode;
  useEffect(() => {
    syncUrlWithState(
      {
        gameMode,
        mapGenerationMode,
        difficultyTier,
        gravityG,
        planetCount,
        boardScale,
        simSpeedScale,
        massMult,
        enableEnemyShip,
        enableBlackHoles,
        enableAsteroids,
        enableWormholes,
        enablePulsars,
        enableBoosters,
        enableShields,
        showGravityVectors,
        showGravityGradients,
        showNetVector,
        level: { seed: levelSeed, generationMode: levelGenerationMode },
      },
      levelSeed,
      isConfigOpen
    );
  }, [
    gameMode,
    mapGenerationMode,
    difficultyTier,
    levelSeed,
    levelGenerationMode,
    gravityG,
    planetCount,
    boardScale,
    simSpeedScale,
    massMult,
    enableEnemyShip,
    enableBlackHoles,
    enableAsteroids,
    enableWormholes,
    enablePulsars,
    enableBoosters,
    enableShields,
    showGravityVectors,
    showGravityGradients,
    showNetVector,
    isConfigOpen,
  ]);

  // Sound Event Bus Subscriptions
  useEffect(() => {
    const unsubs = [
      gameEvents.on('VICTORY', () => {
        playVictorySound(soundEnabled);
        playSnapSound(soundEnabled);
      }),
      gameEvents.on('SNAP', () => playSnapSound(soundEnabled)),
      gameEvents.on('POP', () => playPopSound(soundEnabled)),
    ];
    return () => unsubs.forEach((unsub) => unsub());
  }, [soundEnabled]);

  // Camera System for 2D
  const { viewBox, updateCameraTarget, resetCamera } = useCamera(boardScale);

  const { ship = { x: 0, y: 0 }, target = { x: 500, y: 0, radius: 24 } } = safeLevel;

  // Level Generator Trigger
  const handleNewLevel = useCallback(
    (customConfig) => {
      setIsGeneratingLevel(true);
      setTimeout(() => {
        try {
          const bScale = customConfig?.boardScale !== undefined ? customConfig.boardScale : boardScale;
          const isDuel = gameMode === 'duel';
          const fallbackGenMode = mapGenerationMode === 'duel' ? 'random' : (mapGenerationMode || 'random');
          const genMode = customConfig?.generationMode || (isDuel ? 'duel' : fallbackGenMode);

          const cfg = {
            generationMode: genMode,
            planetCount,
            massMult,
            boardScale: bScale,
            difficultyTier,
            enableBlackHoles: enableBlackHoles || undefined,
            enableAsteroids: enableAsteroids || undefined,
            enableWormholes: enableWormholes || undefined,
            enablePulsars: enablePulsars || undefined,
            enableBoosters: enableBoosters || undefined,
            enableShields: enableShields || undefined,
            enableEnemyShip: isDuel ? true : (enableEnemyShip || undefined),
            ...customConfig,
          };

          const newLvl = generateRandomLevel(960, 600, cfg);
          if (newLvl) {
            dispatch({ type: 'RESET_LEVEL', newLevel: newLvl });
            resetCamera(bScale);
            gameEvents.emit('SNAP');
          }
        } finally {
          setIsGeneratingLevel(false);
        }
      }, 50);
    },
    [
      boardScale,
      gameMode,
      mapGenerationMode,
      planetCount,
      massMult,
      difficultyTier,
      enableBlackHoles,
      enableAsteroids,
      enableWormholes,
      enablePulsars,
      enableBoosters,
      enableShields,
      enableEnemyShip,
      resetCamera,
    ]
  );

  // Physics Loop System
  const { handleLaunch, handleStopFlight } = useGameLoop({
    gameMode,
    gameStatus,
    turnOwner,
    roundCompleted,
    angle,
    power,
    level: safeLevel,
    gravityG,
    simSpeedScale,
    enableEnemyShip,
    dispatch,
    updateCameraTarget,
    handleNewLevel,
  });

  // Pointer & Keyboard Input System for 2D
  const { handlePointerDown, handlePointerMove, handlePointerUp, handlePointerCancel } = useGameInput({
    svgRef,
    ship,
    enemyShip: safeLevel.enemyShip,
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
  });

  // Derived Live Telemetry Metrics
  const currentPos = projectilePos || ship;
  const targetDist = Math.round(
    Math.hypot(
      currentPos.x - target.x,
      currentPos.y - target.y
    )
  );
  const currentSpeed = Math.round(
    Math.hypot(
      projectileVel?.x || 0,
      projectileVel?.y || 0
    ) * 60
  );

  // 2D Gravity Vector Calculations
  const individualVectors = calculateIndividualGravitationalAccels(currentPos.x, currentPos.y, safeLevel, gravityG);
  const netAccel = calculateGravitationalAccel(currentPos.x, currentPos.y, safeLevel, gravityG);

  const netMag = Math.hypot(netAccel.ax || 0, netAccel.ay || 0);
  const netAngle = Math.atan2(netAccel.ay || 0, netAccel.ax || 0);
  const netVectorLength = netMag < 0.05 ? 0 : Math.max(16, Math.min(80, netMag * 45));
  const netVectorEnd = {
    x: currentPos.x + netVectorLength * Math.cos(netAngle),
    y: currentPos.y + netVectorLength * Math.sin(netAngle),
  };

  const arrowHeadLen = 10;
  const netP1 = {
    x: netVectorEnd.x - arrowHeadLen * Math.cos(netAngle - Math.PI / 6),
    y: netVectorEnd.y - arrowHeadLen * Math.sin(netAngle - Math.PI / 6),
  };
  const netP2 = {
    x: netVectorEnd.x - arrowHeadLen * Math.cos(netAngle + Math.PI / 6),
    y: netVectorEnd.y - arrowHeadLen * Math.sin(netAngle + Math.PI / 6),
  };
  const netLabelPos = {
    x: currentPos.x + (netVectorLength + 16) * Math.cos(netAngle),
    y: currentPos.y + (netVectorLength + 16) * Math.sin(netAngle),
  };

  const showAll = showAllPastTrails || roundCompleted;
  const maxPastTrails = showAll ? pastTrails.length : 3;
  const startIndex = pastTrails.length - maxPastTrails;
  const displayedPastTrails = pastTrails.slice(-maxPastTrails).map((trailObj, idx) => ({
    ...trailObj,
    shotNumber: startIndex + idx + 1,
    opacity: roundCompleted ? 0.8 : 0.25 + (idx / maxPastTrails) * 0.45,
  }));

  return (
    <div className={`space-slingshot-viewport ${isFullscreen ? 'is-fullscreen' : ''}`}>
      {/* Top Combined Telemetry, Launch & Header HUD Bar */}
      <SlingshotTelemetryBar
        targetDist={targetDist}
        currentSpeed={currentSpeed}
        netAccelMag={netMag}
        score={score}
        gameStatus={gameStatus}
        enemyAimInfo={enemyAimInfo}
        pastTrails={pastTrails}
        showAllPastTrails={showAllPastTrails}
        onTogglePastTrails={() => dispatch({ type: 'TOGGLE_PAST_TRAILS' })}
        onNewLevel={() => handleNewLevel()}
        onToggleConfig={() => setIsConfigOpen((v) => !v)}
        isConfigOpen={isConfigOpen}
        soundEnabled={soundEnabled}
        onToggleSound={onToggleSound}
        isFullscreen={isFullscreen}
        onToggleFullscreen={onToggleFullscreen}
        angle={angle}
        power={power}
        isSimulating={isSimulating}
        turnOwner={turnOwner}
        roundCompleted={roundCompleted}
        dispatch={dispatch}
        handleLaunch={handleLaunch}
        handleStopFlight={handleStopFlight}
        level={level}
        gameMode={gameMode}
        onToggleGameMode={() => dispatch({ type: 'SET_GAME_MODE' })}
        p1Score={p1Score}
        p2Score={p2Score}
      />

      {/* Main Game Stage Area */}
      <div className="space-stage-container" style={{ position: 'relative', flex: 1, display: 'flex', flexDirection: 'column' }}>
        <SpaceCanvas
          svgRef={svgRef}
          viewBox={viewBox}
          level={safeLevel}
          angle={angle}
          power={power}
          isSimulating={isSimulating}
          turnOwner={turnOwner}
          roundCompleted={roundCompleted}
          gameStatus={gameStatus}
          showGravityGradients={showGravityGradients}
          showGravityVectors={showGravityVectors}
          showNetVector={showNetVector}
          displayedPastTrails={displayedPastTrails}
          enemyAimInfo={enemyAimInfo}
          enemyTrail={enemyTrail}
          enemyProjectilePos={enemyProjectilePos}
          projectilePos={projectilePos}
          projectileVel={projectileVel}
          projectileAccel={projectileAccel}
          trail={trail}
          individualVectors={individualVectors}
          netMag={netMag}
          netVectorEnd={netVectorEnd}
          netP1={netP1}
          netP2={netP2}
          netLabelPos={netLabelPos}
          handlePointerMove={handlePointerMove}
          handlePointerUp={handlePointerUp}
          handlePointerCancel={handlePointerCancel}
          handlePointerDown={handlePointerDown}
        />

        {/* On-Stage Touch & Desktop Launch Controls */}
        <SlingshotLaunchControls
          angle={angle}
          power={power}
          isSimulating={isSimulating}
          turnOwner={turnOwner}
          gameMode={gameMode}
          roundCompleted={roundCompleted}
          gameStatus={gameStatus}
          pastTrails={pastTrails}
          showAllPastTrails={showAllPastTrails}
          onTogglePastTrails={() => dispatch({ type: 'TOGGLE_PAST_TRAILS' })}
          onRematch={() => dispatch({ type: 'REMATCH_DUEL' })}
          dispatch={dispatch}
          handleLaunch={handleLaunch}
          handleStopFlight={handleStopFlight}
          handleNewLevel={handleNewLevel}
        />
      </div>

      {/* Slingshot Configuration & Game Menu Drawer Modal */}
      <SlingshotConfigDrawer
        isOpen={isConfigOpen}
        state={state}
        dispatch={dispatch}
        onClose={() => setIsConfigOpen(false)}
        handleNewLevel={(cfg) => handleNewLevel(cfg)}
        soundEnabled={soundEnabled}
        onToggleSound={onToggleSound}
        pastTrails={pastTrails}
        showAllPastTrails={showAllPastTrails}
        onTogglePastTrails={() => dispatch({ type: 'TOGGLE_PAST_TRAILS' })}
        isFullscreen={isFullscreen}
        onToggleFullscreen={onToggleFullscreen}
      />

      {/* End of Round Summary Banner */}
      {state.showEndSummary && (
        <EndSummaryModal
          roundCompleted={roundCompleted}
          shotOutcome={gameStatus}
          shotsTaken={pastTrails.length}
          currentScore={score}
          level={level}
          pastTrails={pastTrails}
          handleNewLevel={() => handleNewLevel()}
          onDismiss={() => dispatch({ type: 'DISMISS_SUMMARY' })}
          gameMode={gameMode}
          onRematch={() => dispatch({ type: 'REMATCH_DUEL' })}
        />
      )}

      {/* Async Level Generation Spinner Modal */}
      <LevelGenerationModal isOpen={isGeneratingLevel} difficultyTier={difficultyTier} />
    </div>
  );
}
