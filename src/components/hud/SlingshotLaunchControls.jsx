import React from 'react';
import { Play, RotateCcw, Compass, ArrowUpRight, Eye, EyeOff } from 'lucide-react';

export function SlingshotLaunchControls({
  angle,
  pitch = 12,
  yaw = 350,
  power,
  dimensionMode = '2d',
  isSimulating,
  turnOwner = 'player',
  gameMode = 'puzzle',
  roundCompleted,
  gameStatus,
  pastTrails = [],
  showAllPastTrails = false,
  onTogglePastTrails,
  onRematch,
  dispatch,
  handleLaunch,
  handleStopFlight,
  handleNewLevel,
}) {
  const isHumanTurn = turnOwner === 'player' || turnOwner === 'player1' || turnOwner === 'player2';
  const isDisabled = isSimulating || !isHumanTurn || roundCompleted;
  const is3D = dimensionMode === '3d';
  const isDuel = gameMode === 'duel' || turnOwner === 'player1' || turnOwner === 'player2';
  const activePlayerLabel = turnOwner === 'player2' ? 'P2' : 'P1';

  return (
    <div className="slingshot-launch-bar">
      {isDuel && (
        <div
          style={{
            padding: '4px 8px',
            borderRadius: '8px',
            fontSize: '0.74rem',
            fontWeight: 800,
            whiteSpace: 'nowrap',
            background: turnOwner === 'player2' ? 'rgba(239, 68, 68, 0.25)' : 'rgba(6, 182, 212, 0.25)',
            border: `1px solid ${turnOwner === 'player2' ? '#ef4444' : '#06b6d4'}`,
            color: turnOwner === 'player2' ? '#f87171' : '#38bdf8',
          }}
        >
          {activePlayerLabel} Aim
        </div>
      )}

      <div className="launch-inputs" style={{ gap: is3D ? '16px' : undefined }}>
        {is3D ? (
          <>
            {/* 3D Pitch Slider */}
            <div className="launch-control-group">
              <div className="control-label">
                <ArrowUpRight size={16} color="#38bdf8" />
                <span>Pitch (θ):</span>
                <span className="control-val" style={{ color: '#38bdf8' }}>
                  {pitch}°
                </span>
              </div>
              <input
                type="range"
                aria-label="Pitch"
                min="-85"
                max="85"
                value={pitch}
                disabled={isDisabled}
                onChange={(e) => dispatch({ type: 'SET_AIM', pitch: Number(e.target.value) })}
                className="launch-slider"
                style={{ accentColor: '#38bdf8' }}
              />
            </div>

            {/* 3D Yaw Slider */}
            <div className="launch-control-group">
              <div className="control-label">
                <Compass size={16} color="#a855f7" />
                <span>Yaw (φ):</span>
                <span className="control-val" style={{ color: '#a855f7' }}>
                  {yaw}°
                </span>
              </div>
              <input
                type="range"
                aria-label="Yaw"
                min="0"
                max="360"
                value={yaw}
                disabled={isDisabled}
                onChange={(e) => dispatch({ type: 'SET_AIM', yaw: Number(e.target.value) })}
                className="launch-slider"
                style={{ accentColor: '#a855f7' }}
              />
            </div>
          </>
        ) : (
          /* 2D Angle Slider */
          <div className="launch-control-group">
            <div className="control-label">
              <Compass size={16} color="var(--color-corner-a)" />
              <span>Angle (θ):</span>
              <span className="control-val" style={{ color: 'var(--color-corner-a)' }}>
                {angle}°
              </span>
            </div>
            <input
              type="range"
              aria-label="Angle"
              min="0"
              max="360"
              value={angle}
              disabled={isDisabled}
              onChange={(e) => dispatch({ type: 'SET_AIM', angle: Number(e.target.value) })}
              className="launch-slider"
              style={{ accentColor: 'var(--color-corner-a)' }}
            />
          </div>
        )}

        {/* Power Slider */}
        <div className="launch-control-group">
          <div className="control-label">
            <span style={{ color: 'var(--color-corner-c)', fontWeight: '700' }}>⚡</span>
            <span>Power (|v|):</span>
            <span className="control-val" style={{ color: 'var(--color-corner-c)' }}>
              {power}
            </span>
          </div>
          <input
            type="range"
            aria-label="Power"
            min="10"
            max="60"
            value={power}
            disabled={isDisabled}
            onChange={(e) => dispatch({ type: 'SET_AIM', power: Number(e.target.value) })}
            className="launch-slider"
            style={{ accentColor: 'var(--color-corner-c)' }}
          />
        </div>
      </div>

      {/* Action Buttons */}
      <div className="launch-actions">
        <button
          className={isSimulating || gameStatus === 'enemy_flying' ? 'btn-primary btn-danger' : 'btn-primary'}
          disabled={!roundCompleted && !isSimulating && gameStatus !== 'enemy_flying' && !isHumanTurn}
          style={{ padding: '8px 18px', fontSize: '0.88rem', backgroundColor: (isSimulating || gameStatus === 'enemy_flying') ? '#ef4444' : undefined }}
          onClick={() => {
            if (roundCompleted) {
              if (isDuel && onRematch) onRematch();
              else handleNewLevel();
            } else if (isSimulating || gameStatus === 'enemy_flying') {
              handleStopFlight();
            } else {
              handleLaunch();
            }
          }}
        >
          <Play size={16} />
          <span>
            {roundCompleted
              ? (isDuel ? 'Rematch [Space]' : 'Next System [Space]')
              : isSimulating || gameStatus === 'enemy_flying'
              ? 'Stop [Space] 🛑'
              : 'Launch [Space]'}
          </span>
        </button>

        {onTogglePastTrails && (
          <button
            className={`btn-icon ${showAllPastTrails ? 'active' : ''}`}
            onClick={onTogglePastTrails}
            disabled={!pastTrails || pastTrails.length === 0}
            title={showAllPastTrails ? 'Showing All Past Trails' : 'Show All Past Trails'}
            style={{
              padding: '8px 10px',
              fontSize: '0.8rem',
              opacity: pastTrails && pastTrails.length > 0 ? 1 : 0.45,
            }}
          >
            {showAllPastTrails ? <Eye size={15} /> : <EyeOff size={15} />}
            <span className="hide-on-mobile">{showAllPastTrails ? 'Show All' : 'Past Trails'}</span>
          </button>
        )}

        <button
          className="btn-icon"
          onClick={() => handleNewLevel()}
          title="Generate Random Planet System"
          style={{ padding: '8px 12px', fontSize: '0.8rem' }}
        >
          <RotateCcw size={15} />
          <span className="hide-on-mobile">New Orbit</span>
        </button>
      </div>
    </div>
  );
}
