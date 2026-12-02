import { useState } from 'react';
import { assetLoader, resolveAssetUrl } from '../engine/AssetLoader';
import { audioManager } from '../engine/AudioManager';
import { useGameStore } from '../store/useGameStore';

export function WorldMapModal() {
  const manifest = useGameStore((s) => s.manifest);
  const currentMapId = useGameStore((s) => s.currentMapId);
  const setCurrentMapId = useGameStore((s) => s.setCurrentMapId);
  const setActiveModal = useGameStore((s) => s.setActiveModal);

  const worldMap = assetLoader.getWorldMapAtlas();
  const regions = worldMap?.regions ?? [];
  const validMapIds = new Set((manifest?.maps ?? []).map((m) => m.id));

  const initialRegion =
    regions.find((r) => r.spots.some((s) => s.mapId === currentMapId))?.key ??
    regions[0]?.key ??
    'victoria';
  const [selectedKey, setSelectedKey] = useState(initialRegion);

  const activeRegion = regions.find((r) => r.key === selectedKey) ?? regions[0];

  return (
    <div className="ms-modal-backdrop" onClick={() => setActiveModal('none')}>
      <div className="ms-window ms-wm-window" onClick={(e) => e.stopPropagation()}>
        <div className="ms-window-header">
          <span>🗺️ 079 冒险岛世界地图（点击地标即可瞬移）</span>
          <button
            type="button"
            className="ms-close-btn"
            onClick={() => setActiveModal('none')}
            aria-label="关闭世界地图"
          >
            ✕
          </button>
        </div>

        <div className="ms-tab-bar">
          {regions.map((r) => (
            <button
              key={r.key}
              type="button"
              className={`ms-btn ${r.key === activeRegion?.key ? 'primary' : ''}`}
              style={{ padding: '4px 12px', fontSize: 12 }}
              onClick={() => {
                audioManager.playSfx('tab_switch');
                setSelectedKey(r.key);
              }}
            >
              {r.zhName}
            </button>
          ))}
        </div>

        <div style={{ padding: 12, overflowY: 'auto', minHeight: 0 }}>
          {activeRegion ? (
            <div className="ms-wm-stage">
              <img
                className="ms-wm-bg"
                src={resolveAssetUrl(activeRegion.imagePath)}
                alt={activeRegion.zhName}
              />
              {activeRegion.spots
                .filter((spot) => validMapIds.has(spot.mapId))
                .map((spot) => {
                  const isCurrent = spot.mapId === currentMapId;
                  const leftPct = (spot.x / activeRegion.width) * 100;
                  const topPct = (spot.y / activeRegion.height) * 100;
                  return (
                    <button
                      key={spot.mapId}
                      type="button"
                      className={`ms-wm-pin ${isCurrent ? 'active' : ''}`}
                      style={{ left: `${leftPct}%`, top: `${topPct}%` }}
                      title={`传送至 ${spot.zhName}`}
                      onClick={() => {
                        audioManager.playSfx('portal');
                        setCurrentMapId(spot.mapId);
                        setActiveModal('none');
                      }}
                    >
                      <span className={`ms-wm-dot ${spot.type}`} />
                      <span className="ms-wm-pin-label">
                        {isCurrent ? `📍 ${spot.zhName}` : spot.zhName}
                      </span>
                    </button>
                  );
                })}
            </div>
          ) : (
            <div style={{ textAlign: 'center', padding: 32, color: '#64748b' }}>
              世界地图离线资源加载中，或使用左上角小地图按钮直接传送。
            </div>
          )}

          <div
            style={{
              marginTop: 10,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: 12,
              color: '#475569',
            }}
          >
            <span>🔵 经典主城 · 🟠 野外练级图 · 🟡 当前所在位置</span>
            <span>快捷键：<b>M</b> 打开/关闭 · <b>ESC</b> 退出</span>
          </div>
        </div>
      </div>
    </div>
  );
}
