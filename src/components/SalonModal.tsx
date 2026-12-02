import { useState } from 'react';
import { resolveAssetUrl } from '../engine/AssetLoader';
import { audioManager } from '../engine/AudioManager';
import { useChunkedList } from '../hooks/useChunkedList';
import { useGameStore } from '../store/useGameStore';
import { useRuntimeStore } from '../store/useRuntimeStore';
import { HAIR_COLORS } from '../types/game';
import { AvatarPreviewBox } from './AvatarPreviewBox';

export function SalonModal() {
  const manifest = useRuntimeStore((s) => s.manifest);
  const appearance = useGameStore((s) => s.appearance);
  const unlockedHairs = useGameStore((s) => s.unlockedHairs);
  const unlockedFaces = useGameStore((s) => s.unlockedFaces);
  const setSkinId = useGameStore((s) => s.setSkinId);
  const setHair = useGameStore((s) => s.setHair);
  const setHairColor = useGameStore((s) => s.setHairColor);
  const setFace = useGameStore((s) => s.setFace);
  const setActiveModal = useRuntimeStore((s) => s.setActiveModal);

  const [tab, setTab] = useState<'hair' | 'face'>('hair');
  const [royalNotice, setRoyalNotice] = useState<string>('');

  const skins = manifest?.skins ?? [];
  const hairs = manifest?.items.hair ?? [];
  const faces = manifest?.items.face ?? [];
  const chunkedHairs = useChunkedList(hairs, `salon_${tab}`, 40);
  const chunkedFaces = useChunkedList(faces, `salon_${tab}`, 40);

  const rollRoyalHair = () => {
    if (hairs.length === 0) return;
    audioManager.playSfx('gacha_open');
    const chosen = hairs[Math.floor(Math.random() * hairs.length)];
    setHair(chosen.id, true);
    setRoyalNotice(`🎲 皇家理发券生效！获得了【${chosen.zhName || chosen.name}】（已收录图鉴）`);
  };

  const rollRoyalFace = () => {
    if (faces.length === 0) return;
    audioManager.playSfx('gacha_open');
    const chosen = faces[Math.floor(Math.random() * faces.length)];
    setFace(chosen.id, true);
    setRoyalNotice(`🎲 皇家整形券生效！获得了【${chosen.zhName || chosen.name}】（已收录图鉴）`);
  };

  return (
    <div
      className="ms-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="射手村美发整形沙龙"
      onClick={() => setActiveModal('none')}
    >
      <div className="ms-window ms-shop-window" onClick={(e) => e.stopPropagation()}>
        <div className="ms-window-header">
          <span>✂️ 射手村美发整形沙龙（自选 + 皇家盲盒 + 8 色染发）</span>
          <button
            type="button"
            className="ms-close-btn"
            onClick={() => setActiveModal('none')}
            aria-label="关闭沙龙"
          >
            ✕
          </button>
        </div>

        <div className="ms-shop-body">
          <div className="ms-shop-left">
            <div className="ms-tab-bar" style={{ justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', gap: 6 }} aria-label="美发整形分类">
                <button
                  type="button"
                  aria-pressed={tab === 'hair'}
                  className={`ms-btn ${tab === 'hair' ? 'primary' : ''}`}
                  onClick={() => {
                    audioManager.playSfx('tab_switch');
                    setTab('hair');
                  }}
                >
                  💇 经典发型 ({hairs.length} · 已解锁 {unlockedHairs.length})
                </button>
                <button
                  type="button"
                  aria-pressed={tab === 'face'}
                  className={`ms-btn ${tab === 'face' ? 'primary' : ''}`}
                  onClick={() => {
                    audioManager.playSfx('tab_switch');
                    setTab('face');
                  }}
                >
                  👀 经典脸型 ({faces.length} · 已解锁 {unlockedFaces.length})
                </button>
              </div>
              <button
                type="button"
                className="ms-btn amber"
                onClick={tab === 'hair' ? rollRoyalHair : rollRoyalFace}
              >
                🎟️ {tab === 'hair' ? '皇家随机理发券' : '皇家随机整形券'}
              </button>
            </div>

            {royalNotice && (
              <div
                style={{
                  padding: '7px 12px',
                  background: '#fef3c7',
                  borderBottom: '1px solid #f59e0b',
                  fontSize: 12,
                  fontWeight: 700,
                  color: '#92400e',
                }}
              >
                {royalNotice}
              </div>
            )}

            <div className="ms-item-grid">
              {tab === 'hair' ? (
                hairs.length === 0 ? (
                  <div style={{ gridColumn: '1 / -1', textAlign: 'center', color: '#64748b', padding: 32 }}>
                    离线发型资源待合入 `public/assets/items/hair/`。
                  </div>
                ) : (
                  <>
                    {chunkedHairs.visibleItems.map((h) => {
                      const equipped = appearance.hairId === h.id;
                      const owned = unlockedHairs.includes(h.id);
                      return (
                        <button
                          key={h.id}
                          type="button"
                          aria-pressed={equipped}
                          className={`ms-item-card ${equipped ? 'equipped' : ''}`}
                          onClick={() => {
                            audioManager.playSfx('bt_click');
                            setHair(h.id, true);
                          }}
                        >
                          <div className="ms-item-icon">
                            {h.iconPath ? (
                              <img src={resolveAssetUrl(h.iconPath)} alt={h.zhName || h.name} loading="lazy" decoding="async" />
                            ) : (
                              <span>💇</span>
                            )}
                          </div>
                          <div className="ms-item-name">{h.zhName || h.name}</div>
                          {owned && (
                            <span style={{ fontSize: 10, color: '#16a34a', fontWeight: 700 }}>
                              已收录
                            </span>
                          )}
                        </button>
                      );
                    })}
                    {chunkedHairs.hasMore && (
                      <div ref={chunkedHairs.sentinelRef} style={{ gridColumn: '1 / -1', textAlign: 'center', padding: 8 }}>
                        <button type="button" className="ms-btn" onClick={chunkedHairs.showMore}>
                          加载更多发型 ({chunkedHairs.visibleItems.length}/{chunkedHairs.totalCount})
                        </button>
                      </div>
                    )}
                  </>
                )
              ) : faces.length === 0 ? (
                <div style={{ gridColumn: '1 / -1', textAlign: 'center', color: '#64748b', padding: 32 }}>
                  离线脸型资源待合入 `public/assets/items/face/`。
                </div>
              ) : (
                <>
                  {chunkedFaces.visibleItems.map((f) => {
                    const equipped = appearance.faceId === f.id;
                    const owned = unlockedFaces.includes(f.id);
                    return (
                      <button
                        key={f.id}
                        type="button"
                        aria-pressed={equipped}
                        className={`ms-item-card ${equipped ? 'equipped' : ''}`}
                        onClick={() => {
                          audioManager.playSfx('bt_click');
                          setFace(f.id, true);
                        }}
                      >
                        <div className="ms-item-icon">
                          {f.iconPath ? (
                            <img src={resolveAssetUrl(f.iconPath)} alt={f.zhName || f.name} loading="lazy" decoding="async" />
                          ) : (
                            <span>👀</span>
                          )}
                        </div>
                        <div className="ms-item-name">{f.zhName || f.name}</div>
                        {owned && (
                          <span style={{ fontSize: 10, color: '#16a34a', fontWeight: 700 }}>
                            已收录
                          </span>
                        )}
                      </button>
                    );
                  })}
                  {chunkedFaces.hasMore && (
                    <div ref={chunkedFaces.sentinelRef} style={{ gridColumn: '1 / -1', textAlign: 'center', padding: 8 }}>
                      <button type="button" className="ms-btn" onClick={chunkedFaces.showMore}>
                        加载更多脸型 ({chunkedFaces.visibleItems.length}/{chunkedFaces.totalCount})
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          <div className="ms-shop-right">
            <AvatarPreviewBox appearance={appearance} />

            <div>
              <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>🎨 8 色染发剂</div>
              <div className="ms-color-swatches">
                {HAIR_COLORS.map((c) => (
                  <button
                    key={c.key}
                    type="button"
                    className={`ms-swatch ${appearance.hairColor === c.key ? 'active' : ''}`}
                    style={{ background: c.hex }}
                    title={c.label}
                    aria-label={`染发颜色：${c.label}`}
                    aria-pressed={appearance.hairColor === c.key}
                    onClick={() => {
                      audioManager.playSfx('bt_click');
                      setHairColor(c.key);
                    }}
                  />
                ))}
              </div>
            </div>

            {skins.length > 0 && (
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>🧴 肤色护肤</div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {skins.map((sk) => (
                    <button
                      key={sk.id}
                      type="button"
                      className={`ms-btn ${appearance.skinId === sk.id ? 'amber' : ''}`}
                      onClick={() => {
                        audioManager.playSfx('bt_click');
                        setSkinId(sk.id);
                      }}
                    >
                      {sk.zhName || sk.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
