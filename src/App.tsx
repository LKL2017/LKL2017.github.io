import { useEffect, useRef } from 'react';
import { CashShopModal } from './components/CashShopModal';
import { ClassicHud } from './components/ClassicHud';
import { GachaModal } from './components/GachaModal';
import { MegaphoneBanner } from './components/MegaphoneBanner';
import { MiniMap } from './components/MiniMap';
import { SalonModal } from './components/SalonModal';
import { WorldMapModal } from './components/WorldMapModal';
import { assetLoader } from './engine/AssetLoader';
import { audioManager } from './engine/AudioManager';
import { MapScene } from './engine/MapScene';
import { useGameStore } from './store/useGameStore';

function HelpModal({ onClose }: { onClose: () => void }) {
  return (
    <div className="ms-modal-backdrop" onClick={onClose}>
      <div
        className="ms-window"
        style={{ width: 'min(480px, 92vw)', maxHeight: '88vh' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ms-window-header">
          <span>⌨️ 079 经典键位（macOS 专项兼容）</span>
          <button
            type="button"
            className="ms-close-btn"
            onClick={onClose}
            aria-label="关闭键位说明"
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
        </div>
      </div>
    </div>
  );
}

export function App() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<MapScene | null>(null);

  const activeModal = useGameStore((s) => s.activeModal);
  const setActiveModal = useGameStore((s) => s.setActiveModal);
  const hudHidden = useGameStore((s) => s.hudHidden);
  const toggleHudHidden = useGameStore((s) => s.toggleHudHidden);
  const setManifest = useGameStore((s) => s.setManifest);
  const syncDefaultsFromManifest = useGameStore((s) => s.syncDefaultsFromManifest);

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
  }, [setManifest, syncDefaultsFromManifest]);

  return (
    <div className="ms-app-shell">
      <div className="ms-canvas-host" ref={hostRef} />

      <MegaphoneBanner />

      {!hudHidden ? (
        <>
          <MiniMap />
          <ClassicHud />
        </>
      ) : (
        <button
          type="button"
          className="ms-btn primary ms-hud-restore-btn"
          onClick={toggleHudHidden}
        >
          恢复界面 (H)
        </button>
      )}

      {activeModal === 'cashshop' && <CashShopModal />}
      {activeModal === 'salon' && <SalonModal />}
      {activeModal === 'gacha' && <GachaModal />}
      {activeModal === 'worldmap' && <WorldMapModal />}
      {activeModal === 'help' && <HelpModal onClose={() => setActiveModal('none')} />}
    </div>
  );
}
