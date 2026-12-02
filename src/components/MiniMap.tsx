import { resolveAssetUrl } from '../engine/AssetLoader';
import { audioManager } from '../engine/AudioManager';
import { useGameStore } from '../store/useGameStore';

const FALLBACK_MAPS = [
  { id: 100000000, zhName: '射手村', name: 'Henesys' },
  { id: 101000000, zhName: '魔法密林', name: 'Ellinia' },
  { id: 104000000, zhName: '明珠港', name: 'Lith Harbor' },
  { id: 200000000, zhName: '天空之城', name: 'Orbis' },
  { id: 220000000, zhName: '玩具城', name: 'Ludibrium' },
  { id: 104040000, zhName: '射手村训练场 I', name: 'Henesys Hunting Ground I' },
  { id: 104010001, zhName: '猪的海岸', name: 'The Pig Beach' },
];

export function MiniMap() {
  const manifest = useGameStore((s) => s.manifest);
  const currentMapId = useGameStore((s) => s.currentMapId);
  const currentMapBounds = useGameStore((s) => s.currentMapBounds);
  const setCurrentMapId = useGameStore((s) => s.setCurrentMapId);
  const setActiveModal = useGameStore((s) => s.setActiveModal);
  const playerWorldPos = useGameStore((s) => s.playerWorldPos);
  const botsEnabled = useGameStore((s) => s.botsEnabled);
  const setBotsEnabled = useGameStore((s) => s.setBotsEnabled);
  const triggerMobSpawn = useGameStore((s) => s.triggerMobSpawn);
  const triggerBossSpawn = useGameStore((s) => s.triggerBossSpawn);
  const triggerMobClear = useGameStore((s) => s.triggerMobClear);
  const activeMobCount = useGameStore((s) => s.activeMobCount);
  const muted = useGameStore((s) => s.muted);
  const toggleMuted = useGameStore((s) => s.toggleMuted);
  const bgmVolume = useGameStore((s) => s.bgmVolume);
  const setBgmVolume = useGameStore((s) => s.setBgmVolume);

  const maps = manifest?.maps?.length ? manifest.maps : FALLBACK_MAPS;
  const activeMap = maps.find((m) => m.id === currentMapId) ?? maps[0];
  const minimapPath = manifest?.maps.find((m) => m.id === currentMapId)?.minimapPath;

  let dotLeft = Math.max(8, Math.min(92, 50 + playerWorldPos.x / 90));
  let dotTop = Math.max(14, Math.min(86, 55 + playerWorldPos.y / 25));
  if (
    currentMapBounds &&
    currentMapBounds.mapId === currentMapId &&
    currentMapBounds.imgWidth > 0 &&
    currentMapBounds.imgHeight > 0
  ) {
    const px = playerWorldPos.x + currentMapBounds.originX;
    const py = playerWorldPos.y + currentMapBounds.originY;
    dotLeft = Math.max(2, Math.min(98, (px / currentMapBounds.imgWidth) * 100));
    dotTop = Math.max(3, Math.min(97, (py / currentMapBounds.imgHeight) * 100));
  }

  return (
    <>
      <div className="ms-minimap-box">
        <div className="ms-minimap-header">
          <span>📍 {activeMap?.zhName || activeMap?.name || '射手村'}</span>
          <button
            type="button"
            className="ms-btn"
            style={{ padding: '1px 6px', fontSize: 10 }}
            onClick={() => {
              audioManager.playSfx('bt_click');
              setActiveModal('worldmap');
            }}
            title="打开原版世界地图 (M)"
          >
            🗺️ 世界地图
          </button>
        </div>
        <div className="ms-minimap-canvas">
          {minimapPath ? (
            <div className="ms-minimap-img-wrap">
              <img src={resolveAssetUrl(minimapPath)} alt={activeMap?.zhName} />
              <div className="ms-minimap-dot" style={{ left: `${dotLeft}%`, top: `${dotTop}%` }} />
            </div>
          ) : (
            <>
              <span style={{ fontSize: 11, color: '#94a3b8' }}>小地图就绪中…</span>
              <div className="ms-minimap-dot" style={{ left: `${dotLeft}%`, top: `${dotTop}%` }} />
            </>
          )}
        </div>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 4,
            padding: 6,
            borderTop: '1px solid rgba(148,163,184,0.25)',
          }}
        >
          {maps.map((m) => (
            <button
              key={m.id}
              type="button"
              className={`ms-btn ${m.id === currentMapId ? 'amber' : ''}`}
              style={{ padding: '2px 7px', fontSize: 11 }}
              onClick={() => {
                audioManager.playSfx('portal');
                setCurrentMapId(m.id);
              }}
            >
              {m.zhName || m.name}
            </button>
          ))}
        </div>
      </div>

      <div className="ms-top-right-bar">
        <div className="ms-pill-panel">
          <button
            type="button"
            className={`ms-btn ${botsEnabled ? 'active' : ''}`}
            style={{ padding: '3px 8px', fontSize: 11 }}
            onClick={() => setBotsEnabled(!botsEnabled)}
          >
            {botsEnabled ? '👥 人气模式: 开' : '🧘 独享清净'}
          </button>
          <button
            type="button"
            className="ms-btn primary"
            style={{ padding: '3px 8px', fontSize: 11 }}
            onClick={triggerMobSpawn}
          >
            🎒 怪物召唤袋{activeMobCount > 0 ? ` (${activeMobCount})` : ''}
          </button>
          <button
            type="button"
            className="ms-btn amber"
            style={{ padding: '3px 8px', fontSize: 11 }}
            onClick={triggerBossSpawn}
          >
            🍄 召蘑菇王
          </button>
          {activeMobCount > 0 && (
            <button
              type="button"
              className="ms-btn danger"
              style={{ padding: '3px 7px', fontSize: 11 }}
              onClick={triggerMobClear}
            >
              清空
            </button>
          )}
        </div>

        <div className="ms-pill-panel">
          <button
            type="button"
            className="ms-btn"
            style={{ padding: '2px 7px', fontSize: 11 }}
            onClick={toggleMuted}
          >
            {muted ? '🔇 静音' : '🔊 音乐'}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={muted ? 0 : bgmVolume}
            onChange={(e) => setBgmVolume(Number(e.target.value))}
            style={{ width: 64 }}
            aria-label="BGM 音量"
          />
        </div>
      </div>
    </>
  );
}
