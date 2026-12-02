import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { audioManager } from '../engine/AudioManager';
import type { MapScene } from '../engine/MapScene';
import { useGameStore } from '../store/useGameStore';
import { useRuntimeStore } from '../store/useRuntimeStore';
import { EXPRESSION_SLOTS, JOB_META, type JobId } from '../types/game';

const JOB_LIST: JobId[] = ['thief', 'magician', 'bowman', 'warrior', 'beginner'];
const PORTRAIT_ZOOM_STEPS = [1, 1.45, 1.9];
const LANDSCAPE_ZOOM_STEPS = [0.9, 1.15, 1.5];

const FALLBACK_MAPS = [
  { id: 100000000, zhName: '射手村', name: 'Henesys' },
  { id: 101000000, zhName: '魔法密林', name: 'Ellinia' },
  { id: 104000000, zhName: '明珠港', name: 'Lith Harbor' },
  { id: 200000000, zhName: '天空之城', name: 'Orbis' },
  { id: 220000000, zhName: '玩具城', name: 'Ludibrium' },
  { id: 104040000, zhName: '射手村训练场 I', name: 'Henesys Hunting Ground I' },
  { id: 104010001, zhName: '猪的海岸', name: 'The Pig Beach' },
];

interface DpadState {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
}

const EMPTY_DPAD: DpadState = { left: false, right: false, up: false, down: false };

interface MobileHudProps {
  sceneRef: RefObject<MapScene | null>;
}

export function MobileHud({ sceneRef }: MobileHudProps) {
  const manifest = useRuntimeStore((s) => s.manifest);
  const currentMapId = useGameStore((s) => s.currentMapId);
  const setCurrentMapId = useGameStore((s) => s.setCurrentMapId);
  const playerName = useGameStore((s) => s.playerName);
  const setPlayerName = useGameStore((s) => s.setPlayerName);
  const job = useGameStore((s) => s.job);
  const setJob = useGameStore((s) => s.setJob);
  const muted = useGameStore((s) => s.muted);
  const toggleMuted = useGameStore((s) => s.toggleMuted);

  const isSitting = useRuntimeStore((s) => s.isSitting);
  const toggleSitting = useRuntimeStore((s) => s.toggleSitting);
  const triggerExpression = useRuntimeStore((s) => s.triggerExpression);
  const setActiveModal = useRuntimeStore((s) => s.setActiveModal);
  const toggleHudHidden = useRuntimeStore((s) => s.toggleHudHidden);
  const mobileDrawer = useRuntimeStore((s) => s.mobileDrawer);
  const setMobileDrawer = useRuntimeStore((s) => s.setMobileDrawer);
  const setWardrobeSection = useRuntimeStore((s) => s.setWardrobeSection);
  const isLandscape = useRuntimeStore((s) => s.isMobileLandscape);
  const mobileDpadVisible = useRuntimeStore((s) => s.mobileDpadVisible);
  const setMobileDpadVisible = useRuntimeStore((s) => s.setMobileDpadVisible);
  const mobileBotsEnabled = useRuntimeStore((s) => s.mobileBotsEnabled);
  const setMobileBotsEnabled = useRuntimeStore((s) => s.setMobileBotsEnabled);
  const stageZoom = useRuntimeStore((s) => s.stageZoom);
  const setStageZoom = useRuntimeStore((s) => s.setStageZoom);
  const loadingLabel = useRuntimeStore((s) => s.loadingLabel);
  const skillCooldownRatio = useRuntimeStore((s) => s.skillCooldownRatio);
  const triggerStageAction = useRuntimeStore((s) => s.triggerStageAction);
  const triggerMobSpawn = useRuntimeStore((s) => s.triggerMobSpawn);
  const triggerBossSpawn = useRuntimeStore((s) => s.triggerBossSpawn);
  const triggerMobClear = useRuntimeStore((s) => s.triggerMobClear);
  const activeMobCount = useRuntimeStore((s) => s.activeMobCount);

  const [mapPickerOpen, setMapPickerOpen] = useState(false);
  const [exprOpen, setExprOpen] = useState(false);
  const [nameDraft, setNameDraft] = useState(playerName);
  const [dpadDir, setDpadDir] = useState<DpadState>(EMPTY_DPAD);

  const dpadRef = useRef<HTMLDivElement | null>(null);
  const dpadPointerIdRef = useRef<number | null>(null);
  const dpadDirRef = useRef<DpadState>(EMPTY_DPAD);
  const holdTimerRef = useRef<number | null>(null);
  const holdIntervalRef = useRef<number | null>(null);

  useEffect(() => {
    setNameDraft(playerName);
  }, [playerName]);

  const applyDpadDir = useCallback(
    (next: DpadState) => {
      const prev = dpadDirRef.current;
      if (
        prev.left === next.left &&
        prev.right === next.right &&
        prev.up === next.up &&
        prev.down === next.down
      ) {
        return;
      }
      dpadDirRef.current = next;
      setDpadDir(next);
      sceneRef.current?.setVirtualKey('ArrowLeft', next.left);
      sceneRef.current?.setVirtualKey('ArrowRight', next.right);
      sceneRef.current?.setVirtualKey('ArrowUp', next.up);
      sceneRef.current?.setVirtualKey('ArrowDown', next.down);
    },
    [sceneRef],
  );

  const clearDpad = useCallback(() => {
    dpadPointerIdRef.current = null;
    applyDpadDir(EMPTY_DPAD);
  }, [applyDpadDir]);

  useEffect(() => {
    if (!mobileDpadVisible || mobileDrawer !== 'none') {
      clearDpad();
    }
  }, [mobileDpadVisible, mobileDrawer, clearDpad]);

  useEffect(() => {
    return () => {
      if (holdTimerRef.current !== null) window.clearTimeout(holdTimerRef.current);
      if (holdIntervalRef.current !== null) window.clearInterval(holdIntervalRef.current);
      clearDpad();
    };
  }, [clearDpad]);

  const maps = manifest?.maps?.length ? manifest.maps : FALLBACK_MAPS;
  const activeMap = maps.find((m) => m.id === currentMapId) ?? maps[0];

  const stopHoldAttack = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (holdIntervalRef.current !== null) {
      window.clearInterval(holdIntervalRef.current);
      holdIntervalRef.current = null;
    }
  };

  const startHoldAttack = () => {
    stopHoldAttack();
    navigator.vibrate?.(10);
    triggerStageAction('attack');
    holdTimerRef.current = window.setTimeout(() => {
      holdIntervalRef.current = window.setInterval(() => {
        triggerStageAction('attack');
      }, 280);
    }, 260);
  };

  const cycleZoom = () => {
    audioManager.playSfx('bt_click');
    const steps = isLandscape ? LANDSCAPE_ZOOM_STEPS : PORTRAIT_ZOOM_STEPS;
    const idx = steps.findIndex((z) => Math.abs(z - stageZoom) < 0.15);
    const next = steps[(idx + 1) % steps.length];
    setStageZoom(next);
  };

  const commitName = (raw: string) => {
    const normalized = raw.trim().slice(0, 14) || '枫叶旅人';
    setPlayerName(normalized);
    setNameDraft(normalized);
  };

  const updateDpadFromPointer = (clientX: number, clientY: number) => {
    const el = dpadRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const dx = clientX - (rect.left + rect.width / 2);
    const dy = clientY - (rect.top + rect.height / 2);
    const dist = Math.hypot(dx, dy);
    if (dist < 10) {
      applyDpadDir(EMPTY_DPAD);
      return;
    }

    const absX = Math.abs(dx);
    const absY = Math.abs(dy);
    let left = false;
    let right = false;
    let up = false;
    let down = false;

    if (absX >= 14 && (absX >= absY * 0.55 || absX > 22)) {
      left = dx < 0;
      right = dx > 0;
    }
    if (absY >= 14 && (absY >= absX * 0.55 || absY > 22)) {
      up = dy < 0;
      down = dy > 0;
    }
    if (!left && !right && !up && !down) {
      if (absX >= absY) {
        left = dx < 0;
        right = dx > 0;
      } else {
        up = dy < 0;
        down = dy > 0;
      }
    }
    applyDpadDir({ left, right, up, down });
  };

  const isSheetOpen = mobileDrawer === 'wardrobe';

  const renderJobTabs = () => (
    <div className="ms-mobile-job-scroll" role="tablist" aria-label="切换展示职业">
      {JOB_LIST.map((j) => (
        <button
          key={j}
          type="button"
          role="tab"
          aria-selected={job === j}
          className={`ms-mobile-job-pill ${job === j ? 'active' : ''}`}
          onClick={() => {
            audioManager.playSfx('tab_switch');
            setJob(j);
          }}
        >
          {JOB_META[j].name}
        </button>
      ))}
    </div>
  );

  const renderZoomPill = () => (
    <button
      type="button"
      className="ms-mobile-zoom-pill"
      aria-label={`舞台缩放 ${stageZoom.toFixed(1)} 倍`}
      onClick={cycleZoom}
    >
      🔍 {stageZoom.toFixed(1)}×
    </button>
  );

  const renderExprTray = () =>
    exprOpen ? (
      <div className="ms-mobile-expr-tray" role="toolbar" aria-label="表情选择">
        {EXPRESSION_SLOTS.map((ex) => (
          <button
            key={ex.key}
            type="button"
            className="ms-mobile-expr-pill"
            onClick={() => {
              audioManager.playSfx('bt_click');
              triggerExpression(ex.key);
            }}
          >
            {ex.label}
          </button>
        ))}
      </div>
    ) : null;

  const renderDpadOrFlip = () =>
    mobileDpadVisible ? (
      <div
        ref={dpadRef}
        className={`ms-dpad ${dpadDir.left || dpadDir.right || dpadDir.up || dpadDir.down ? 'engaging' : ''}`}
        role="group"
        aria-label="触屏方向虚拟键"
        onPointerDown={(e) => {
          e.preventDefault();
          dpadPointerIdRef.current = e.pointerId;
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // ignore if synthetic pointer event
          }
          updateDpadFromPointer(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (dpadPointerIdRef.current !== e.pointerId) return;
          updateDpadFromPointer(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (dpadPointerIdRef.current === e.pointerId || dpadPointerIdRef.current === null) {
            clearDpad();
          }
        }}
        onPointerCancel={clearDpad}
        onLostPointerCapture={clearDpad}
      >
        <div className="ms-dpad-pivot" aria-hidden="true" />
        <button
          type="button"
          className={`ms-dpad-btn up ${dpadDir.up ? 'active' : ''}`}
          aria-label="上 / 爬梯 / 传送门"
        >
          ▲
        </button>
        <button
          type="button"
          className={`ms-dpad-btn left ${dpadDir.left ? 'active' : ''}`}
          aria-label="向左移动"
        >
          ◀
        </button>
        <button
          type="button"
          className={`ms-dpad-btn right ${dpadDir.right ? 'active' : ''}`}
          aria-label="向右移动"
        >
          ▶
        </button>
        <button
          type="button"
          className={`ms-dpad-btn down ${dpadDir.down ? 'active' : ''}`}
          aria-label="下 / 趴下"
        >
          ▼
        </button>
      </div>
    ) : (
      <button
        type="button"
        className="ms-mobile-tool-btn"
        aria-label="转身切换朝向"
        onClick={() => {
          audioManager.playSfx('bt_click');
          triggerStageAction('flip');
        }}
      >
        🔄
      </button>
    );

  const renderCombatCluster = () => (
    <div className="ms-mobile-combat-cluster">
      <div className="ms-combat-secondary-row">
        {job === 'magician' && (
          <button
            type="button"
            className="ms-mobile-skill-mini"
            aria-label="法师瞬间移动"
            onClick={() => {
              navigator.vibrate?.(8);
              triggerStageAction('teleport');
            }}
          >
            ⚡
          </button>
        )}
        <button
          type="button"
          className="ms-mobile-jump-btn"
          aria-label="跳跃"
          onPointerDown={(e) => {
            e.preventDefault();
            navigator.vibrate?.(8);
            sceneRef.current?.triggerVirtualKey('Space');
          }}
        >
          跳
        </button>
      </div>

      <div className="ms-combat-primary-row">
        <button
          type="button"
          className="ms-mobile-combat-btn attack"
          aria-label="普通攻击（长按连招）"
          onPointerDown={(e) => {
            e.preventDefault();
            startHoldAttack();
          }}
          onPointerUp={stopHoldAttack}
          onPointerCancel={stopHoldAttack}
          onPointerLeave={stopHoldAttack}
        >
          <span className="ms-combat-icon" aria-hidden="true">⚔️</span>
          <span className="ms-combat-label">普攻</span>
        </button>
        <button
          type="button"
          className="ms-mobile-combat-btn skill"
          aria-label={`释放技能 ${JOB_META[job].skillName}`}
          onClick={() => {
            navigator.vibrate?.(12);
            triggerStageAction('skill');
          }}
        >
          {skillCooldownRatio > 0 && (
            <span
              className="ms-skill-cd-fill"
              style={{ height: `${Math.round(skillCooldownRatio * 100)}%` }}
              aria-hidden="true"
            />
          )}
          <span className="ms-combat-icon" aria-hidden="true">✨</span>
          <span className="ms-combat-label">{JOB_META[job].skillName}</span>
        </button>
      </div>
    </div>
  );

  const renderUtilBar = (compactLabel: boolean) => (
    <div className="ms-mobile-util-bar">
      <button
        type="button"
        className="ms-btn amber ms-mobile-util-cta"
        onClick={() => {
          audioManager.playSfx('bt_click');
          setExprOpen(false);
          setMobileDrawer('wardrobe');
        }}
      >
        {compactLabel ? '👗 试衣' : '👗 试衣换装'}
      </button>
      <button
        type="button"
        className={`ms-mobile-util-btn ${isSitting ? 'active' : ''}`}
        aria-pressed={isSitting}
        aria-label={isSitting ? '起身' : '坐椅子'}
        onClick={() => {
          audioManager.playSfx('bt_click');
          toggleSitting();
        }}
      >
        {isSitting ? '🪑 起身' : '🪑 坐椅'}
      </button>
      <button
        type="button"
        className={`ms-mobile-util-btn ${exprOpen ? 'active' : ''}`}
        aria-expanded={exprOpen}
        aria-label="面部表情"
        onClick={() => {
          audioManager.playSfx('bt_click');
          setExprOpen((v) => !v);
        }}
      >
        😊 表情
      </button>
    </div>
  );

  return (
    <div className={`ms-mobile-hud-root ${isLandscape ? 'is-landscape' : ''}`}>
      {/* Top Compact Status Bar (merged single-row in landscape!) */}
      <header className="ms-mobile-topbar">
        <button
          type="button"
          className="ms-mobile-map-btn"
          aria-expanded={mapPickerOpen}
          aria-label="切换地图"
          onClick={() => {
            audioManager.playSfx('bt_click');
            setMapPickerOpen((v) => !v);
            if (mobileDrawer === 'more') setMobileDrawer('none');
          }}
        >
          <span className="ms-mobile-map-label">📍 {activeMap?.zhName || activeMap?.name || '射手村'}</span>
          <span aria-hidden="true" style={{ flexShrink: 0 }}>▾</span>
        </button>

        {isLandscape && !isSheetOpen && renderJobTabs()}

        {(!isLandscape || !isSheetOpen) && (
          <div className="ms-mobile-top-actions">
            {isLandscape && renderZoomPill()}
            <button
              type="button"
              className="ms-mobile-icon-btn"
              aria-label={muted ? '取消静音' : '静音音乐'}
              aria-pressed={muted}
              onClick={toggleMuted}
            >
              {muted ? '🔇' : '🔊'}
            </button>
            <button
              type="button"
              className="ms-mobile-icon-btn"
              aria-label="纯净拍照模式"
              onClick={toggleHudHidden}
            >
              📷
            </button>
            <button
              type="button"
              className={`ms-mobile-icon-btn ${mobileDrawer === 'more' ? 'active' : ''}`}
              aria-label="更多功能"
              aria-expanded={mobileDrawer === 'more'}
              onClick={() => {
                audioManager.playSfx('bt_click');
                setMapPickerOpen(false);
                setMobileDrawer(mobileDrawer === 'more' ? 'none' : 'more');
              }}
            >
              ⋯
            </button>
          </div>
        )}
      </header>

      {/* Portrait Sub-bar: Job Switcher & Zoom Pill */}
      {!isLandscape && !isSheetOpen && (
        <div className="ms-mobile-subbar">
          {renderJobTabs()}
          {renderZoomPill()}
        </div>
      )}

      {loadingLabel && (
        <div className="ms-mobile-loading" role="status" aria-live="polite">
          {loadingLabel}
        </div>
      )}

      {/* Map Quick Picker Popover */}
      {mapPickerOpen && (
        <div
          className="ms-mobile-popover-backdrop"
          onClick={() => setMapPickerOpen(false)}
        >
          <div
            className="ms-mobile-popover"
            role="dialog"
            aria-modal="true"
            aria-label="选择地图"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="ms-mobile-popover-title">选择怀旧场景</div>
            <div className="ms-mobile-map-grid">
              {maps.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={`ms-btn ms-touch-btn ${m.id === currentMapId ? 'amber' : ''}`}
                  onClick={() => {
                    audioManager.playSfx('portal');
                    setCurrentMapId(m.id);
                    setMapPickerOpen(false);
                  }}
                >
                  {m.id === currentMapId ? `📍 ${m.zhName || m.name}` : m.zhName || m.name}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="ms-btn primary ms-touch-btn"
              style={{ width: '100%', marginTop: 8 }}
              onClick={() => {
                audioManager.playSfx('bt_click');
                setMapPickerOpen(false);
                setActiveModal('worldmap');
              }}
            >
              🗺️ 打开原版世界地图
            </button>
          </div>
        </div>
      )}

      {/* More Menu Popover */}
      {mobileDrawer === 'more' && (
        <div
          className="ms-mobile-popover-backdrop"
          onClick={() => setMobileDrawer('none')}
        >
          <div
            className="ms-mobile-popover ms-mobile-more-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="更多设置与功能"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="ms-mobile-popover-header">
              <span>⚙️ 展示与玩法设置</span>
              <button
                type="button"
                className="ms-close-btn ms-touch-close"
                aria-label="关闭更多菜单"
                onClick={() => setMobileDrawer('none')}
              >
                ✕
              </button>
            </div>

            <div className="ms-mobile-more-row">
              <label htmlFor="ms-mobile-name" className="ms-mobile-field-label">
                角色昵称
              </label>
              <input
                id="ms-mobile-name"
                className="ms-name-input ms-mobile-input"
                value={nameDraft}
                maxLength={14}
                onChange={(e) => setNameDraft(e.target.value.slice(0, 14))}
                onBlur={() => commitName(nameDraft)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                    commitName(nameDraft);
                    e.currentTarget.blur();
                  }
                }}
              />
            </div>

            <div className="ms-mobile-more-grid">
              <button
                type="button"
                className={`ms-btn ms-touch-btn ${mobileDpadVisible ? 'active' : ''}`}
                aria-pressed={mobileDpadVisible}
                onClick={() => {
                  audioManager.playSfx('bt_click');
                  setMobileDpadVisible(!mobileDpadVisible);
                }}
              >
                {mobileDpadVisible ? '🎮 方向键: 开' : '🎮 方向键: 关'}
              </button>
              <button
                type="button"
                className={`ms-btn ms-touch-btn ${mobileBotsEnabled ? 'active' : ''}`}
                aria-pressed={mobileBotsEnabled}
                onClick={() => {
                  audioManager.playSfx('bt_click');
                  setMobileBotsEnabled(!mobileBotsEnabled);
                }}
              >
                {mobileBotsEnabled ? '👥 热闹路人: 开' : '🧘 独享清净'}
              </button>
              <button
                type="button"
                className="ms-btn amber ms-touch-btn"
                onClick={() => {
                  audioManager.playSfx('bt_click');
                  setWardrobeSection('gacha');
                  setMobileDrawer('wardrobe');
                }}
              >
                🎰 百宝箱扭蛋
              </button>
              <button
                type="button"
                className="ms-btn primary ms-touch-btn"
                onClick={() => {
                  audioManager.playSfx('bt_click');
                  setMobileDrawer('none');
                  setActiveModal('worldmap');
                }}
              >
                🗺️ 原版世界地图
              </button>
              <button
                type="button"
                className="ms-btn primary ms-touch-btn"
                onClick={() => {
                  audioManager.playSfx('bt_click');
                  triggerMobSpawn();
                  setMobileDrawer('none');
                }}
              >
                🎒 召唤怪物{activeMobCount > 0 ? ` (${activeMobCount})` : ''}
              </button>
              <button
                type="button"
                className="ms-btn amber ms-touch-btn"
                onClick={() => {
                  audioManager.playSfx('bt_click');
                  triggerBossSpawn();
                  setMobileDrawer('none');
                }}
              >
                🍄 召唤蘑菇王
              </button>
              {activeMobCount > 0 && (
                <button
                  type="button"
                  className="ms-btn danger ms-touch-btn"
                  onClick={() => {
                    audioManager.playSfx('bt_click');
                    triggerMobClear();
                    setMobileDrawer('none');
                  }}
                >
                  🧹 清空怪物
                </button>
              )}
              <button
                type="button"
                className="ms-btn ms-touch-btn"
                onClick={() => {
                  audioManager.playSfx('bt_click');
                  setMobileDrawer('none');
                  setActiveModal('help');
                }}
              >
                📖 手势与说明
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom Controls Stack (hidden while Wardrobe Sheet is open) */}
      {!isSheetOpen &&
        (isLandscape ? (
          <div className="ms-mobile-landscape-bottom">
            {renderDpadOrFlip()}
            <div className="ms-mobile-landscape-center">
              {renderExprTray()}
              {renderUtilBar(true)}
            </div>
            {renderCombatCluster()}
          </div>
        ) : (
          <div className="ms-mobile-dock-wrap">
            {renderExprTray()}
            <div className="ms-mobile-gamepad-row">
              {renderDpadOrFlip()}
              {renderCombatCluster()}
            </div>
            {renderUtilBar(false)}
          </div>
        ))}
    </div>
  );
}
