import { useEffect, useRef } from 'react';
import { CashShopModal } from './components/CashShopModal';
import { ClassicHud } from './components/ClassicHud';
import { GachaModal } from './components/GachaModal';
import { MegaphoneBanner } from './components/MegaphoneBanner';
import { MiniMap } from './components/MiniMap';
import { MobileHud } from './components/MobileHud';
import { MobileWardrobeSheet } from './components/MobileWardrobeSheet';
import { SalonModal } from './components/SalonModal';
import { WorldMapModal } from './components/WorldMapModal';
import { assetLoader } from './engine/AssetLoader';
import { audioManager } from './engine/AudioManager';
import { MapScene } from './engine/MapScene';
import { useViewportMode } from './hooks/useViewportMode';
import { useGameStore } from './store/useGameStore';
import { useRuntimeStore } from './store/useRuntimeStore';

declare global {
  interface Window {
    __MS_DIAG__?: {
      getAssetStats: () => ReturnType<typeof assetLoader.getDiagnostics>;
      getStateSnapshot: () => {
        currentMapId: number;
        playerName: string;
        job: string;
        muted: boolean;
        botsEnabled: boolean;
        assetsReady: boolean;
        activeModal: string;
        hudHidden: boolean;
        isSitting: boolean;
        playerWorldPos: { x: number; y: number };
        currentMapBounds: ReturnType<typeof useRuntimeStore.getState>['currentMapBounds'];
        activeMobCount: number;
        isMobileMode: boolean;
        isMobileLandscape: boolean;
        mobileDrawer: string;
        stageZoom: number;
        autoAttackDemo: boolean;
        activeCanvasCount: number;
      };
    };
  }
}

function HelpModal({ onClose, isMobile }: { onClose: () => void; isMobile: boolean }) {
  return (
    <div
      className="ms-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="操作说明"
      onClick={onClose}
    >
      <div
        className="ms-window"
        style={{ width: 'min(480px, 92vw)', maxHeight: '88dvh' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ms-window-header">
          <span>{isMobile ? '📱 手机触屏展示操作说明' : '⌨️ 079 经典键位（macOS 专项兼容）'}</span>
          <button
            type="button"
            className={`ms-close-btn ${isMobile ? 'ms-touch-close' : ''}`}
            onClick={onClose}
            aria-label="关闭操作说明"
          >
            ✕
          </button>
        </div>
        <div
          style={{
            padding: 16,
            fontSize: 13,
            lineHeight: 1.85,
            color: '#1e293b',
            overflowY: 'auto',
            minHeight: 0,
          }}
        >
          {isMobile ? (
            <>
              <div><b>◀ ▶ ▲ ▼ 方向虚拟键</b>：直接滑控或点按移动、爬梯/绳索、靠近传送门按 ▲ 切图、▼ 趴下</div>
              <div><b>跳 / ⚔️ 普攻 / ✨ 技能</b>：跳跃（飞侠二段跳）、轻点挥砍/长按连招、释放职业技能</div>
              <div><b>👗 试衣换装</b>：打开底部试衣抽屉，实时试穿点装/武器/发型/椅子并自动推进镜头</div>
              <div><b>🔁 连招试演</b>：在试衣间内可直接点「试挥 / 连招 / 技能」实时检验武器与动作</div>
              <div><b>🤏 双指捏合</b>：自由缩放舞台焦距（也可点 🔍 倍率按钮切换）</div>
              <div><b>↔️ 左右轻滑舞台</b>：快速让角色转身查看正反面装扮</div>
              <div><b>⚙️ 更多菜单（⋯）</b>：可开关虚拟方向键、人气路人、改名、召唤怪物或开扭蛋机</div>
            </>
          ) : (
            <>
              <div><b>← / → / ↑ / ↓</b>：行走、爬梯子/绳索、靠近传送门按 ↑ 切图</div>
              <div><b>Space 或 Alt(Option)</b>：跳跃（飞侠空中再按一次触发二段跳）</div>
              <div><b>↓ + Space/Alt</b>：从当前高台下跳</div>
              <div><b>X 或 Ctrl</b>：普通攻击（Mac 推荐用 <b>X</b>，避免误触系统切桌面）</div>
              <div><b>W 或 Shift</b>：释放当前职业招牌观赏特效</div>
              <div><b>Q</b>：法师专属瞬间移动</div>
              <div><b>Z</b>：拾取地上掉落的金币与枫叶</div>
              <div><b>C</b>：坐下经典椅子挂机 / 起身</div>
              <div><b>M</b>：打开 / 关闭原版世界地图（<b>ESC</b> 关闭当前弹窗）</div>
              <div><b>1~7 或 F1~F7</b>：切换经典面部表情（笑/哭/气/晕/眨眼/开心/亲亲）</div>
              <div><b>H</b>：纯净拍照模式（隐藏/恢复所有 UI） · <b>\</b>：显示/隐藏 Foothold 调试线</div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function App() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<MapScene | null>(null);
  const gestureRef = useRef<{
    startX: number;
    startY: number;
    pinchStartDist: number;
    pinchStartZoom: number;
    swiped: boolean;
  }>({
    startX: 0,
    startY: 0,
    pinchStartDist: 0,
    pinchStartZoom: 1.45,
    swiped: false,
  });

  const { isMobile, isLandscape } = useViewportMode();
  const activeModal = useRuntimeStore((s) => s.activeModal);
  const setActiveModal = useRuntimeStore((s) => s.setActiveModal);
  const hudHidden = useRuntimeStore((s) => s.hudHidden);
  const toggleHudHidden = useRuntimeStore((s) => s.toggleHudHidden);
  const setManifest = useRuntimeStore((s) => s.setManifest);
  const setMobileMode = useRuntimeStore((s) => s.setMobileMode);
  const setLoadingLabel = useRuntimeStore((s) => s.setLoadingLabel);
  const syncDefaultsFromManifest = useGameStore((s) => s.syncDefaultsFromManifest);

  useEffect(() => {
    setMobileMode(isMobile, isLandscape);
  }, [isMobile, isLandscape, setMobileMode]);

  useEffect(() => {
    window.__MS_DIAG__ = {
      getAssetStats: () => assetLoader.getDiagnostics(),
      getStateSnapshot: () => {
        const g = useGameStore.getState();
        const r = useRuntimeStore.getState();
        return {
          currentMapId: g.currentMapId,
          playerName: g.playerName,
          job: g.job,
          muted: g.muted,
          botsEnabled: g.botsEnabled,
          assetsReady: r.assetsReady,
          activeModal: r.activeModal,
          hudHidden: r.hudHidden,
          isSitting: r.isSitting,
          playerWorldPos: r.playerWorldPos,
          currentMapBounds: r.currentMapBounds,
          activeMobCount: r.activeMobCount,
          isMobileMode: r.isMobileMode,
          isMobileLandscape: r.isMobileLandscape,
          mobileDrawer: r.mobileDrawer,
          stageZoom: r.stageZoom,
          autoAttackDemo: r.autoAttackDemo,
          activeCanvasCount: document.querySelectorAll('canvas').length,
        };
      },
    };
    return () => {
      delete window.__MS_DIAG__;
    };
  }, []);

  useEffect(() => {
    if (activeModal !== 'none' && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, [activeModal]);

  useEffect(() => {
    let cancelled = false;

    const boot = async () => {
      try {
        const manifest = await assetLoader.loadManifest();
        if (cancelled) return;
        setManifest(manifest, null);
        syncDefaultsFromManifest(manifest);
        audioManager.registerSfxMap(manifest.audio?.sfx);
      } catch (err) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : 'offline manifest not found';
        setManifest(null, msg);
        setLoadingLabel(null);
      }

      if (cancelled || !hostRef.current) return;
      const scene = new MapScene(hostRef.current);
      sceneRef.current = scene;
      await scene.init();
    };

    void boot();

    return () => {
      cancelled = true;
      sceneRef.current?.destroy();
      sceneRef.current = null;
    };
  }, [setManifest, setLoadingLabel, syncDefaultsFromManifest]);

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const r = useRuntimeStore.getState();
    if (!r.isMobileMode || r.activeModal !== 'none' || r.mobileDrawer === 'more') {
      return;
    }
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      gestureRef.current.pinchStartDist = Math.hypot(dx, dy);
      gestureRef.current.pinchStartZoom = r.stageZoom;
      gestureRef.current.swiped = true;
    } else if (e.touches.length === 1) {
      gestureRef.current.startX = e.touches[0].clientX;
      gestureRef.current.startY = e.touches[0].clientY;
      gestureRef.current.pinchStartDist = 0;
      gestureRef.current.swiped = false;
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const r = useRuntimeStore.getState();
    if (!r.isMobileMode || r.activeModal !== 'none' || r.mobileDrawer === 'more') {
      return;
    }
    if (e.touches.length === 2 && gestureRef.current.pinchStartDist > 10) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const scale = dist / gestureRef.current.pinchStartDist;
      r.setStageZoom(gestureRef.current.pinchStartZoom * scale);
    } else if (e.touches.length === 1 && !gestureRef.current.swiped && r.mobileDrawer === 'none') {
      const dx = e.touches[0].clientX - gestureRef.current.startX;
      const dy = e.touches[0].clientY - gestureRef.current.startY;
      if (Math.abs(dx) > 46 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        gestureRef.current.swiped = true;
        r.triggerStageAction('flip');
      }
    }
  };

  return (
    <div className={`ms-app-shell ${isMobile && isLandscape ? 'is-mobile-landscape' : ''}`}>
      <div
        className="ms-canvas-host"
        ref={hostRef}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
      />

      <MegaphoneBanner />

      {!hudHidden ? (
        isMobile ? (
          <MobileHud sceneRef={sceneRef} />
        ) : (
          <>
            <MiniMap />
            <ClassicHud />
          </>
        )
      ) : (
        <button
          type="button"
          className="ms-btn primary ms-hud-restore-btn"
          onClick={toggleHudHidden}
        >
          {isMobile ? '恢复界面' : '恢复界面 (H)'}
        </button>
      )}

      {isMobile && <MobileWardrobeSheet />}

      {!isMobile && activeModal === 'cashshop' && <CashShopModal />}
      {!isMobile && activeModal === 'salon' && <SalonModal />}
      {activeModal === 'gacha' && <GachaModal />}
      {activeModal === 'worldmap' && <WorldMapModal />}
      {activeModal === 'help' && <HelpModal isMobile={isMobile} onClose={() => setActiveModal('none')} />}
    </div>
  );
}
