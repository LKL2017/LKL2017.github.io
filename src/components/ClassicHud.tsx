import { useEffect, useRef, useState } from 'react';
import { audioManager } from '../engine/AudioManager';
import { useGameStore } from '../store/useGameStore';
import { useRuntimeStore } from '../store/useRuntimeStore';
import { EXPRESSION_SLOTS, JOB_META, type JobId } from '../types/game';

const JOB_LIST: JobId[] = ['thief', 'magician', 'bowman', 'warrior', 'beginner'];

export function ClassicHud() {
  const playerName = useGameStore((s) => s.playerName);
  const setPlayerName = useGameStore((s) => s.setPlayerName);
  const job = useGameStore((s) => s.job);
  const setJob = useGameStore((s) => s.setJob);
  const isSitting = useRuntimeStore((s) => s.isSitting);
  const toggleSitting = useRuntimeStore((s) => s.toggleSitting);
  const triggerExpression = useRuntimeStore((s) => s.triggerExpression);
  const setActiveModal = useRuntimeStore((s) => s.setActiveModal);
  const toggleHudHidden = useRuntimeStore((s) => s.toggleHudHidden);

  const [nameDraft, setNameDraft] = useState(playerName);
  const isEditingRef = useRef(false);
  const isComposingRef = useRef(false);

  useEffect(() => {
    if (!isEditingRef.current) {
      setNameDraft(playerName);
    }
  }, [playerName]);

  const commitName = (raw: string) => {
    const normalized = raw.trim().slice(0, 14) || '枫叶旅人';
    setPlayerName(normalized);
    setNameDraft(normalized);
  };

  const openModal = (modal: 'cashshop' | 'salon' | 'gacha' | 'worldmap' | 'help') => {
    audioManager.playSfx('bt_click');
    setActiveModal(modal);
  };

  return (
    <div className="ms-bottom-hud">
      <div className="ms-hud-row">
        <div className="ms-hud-identity">
          <input
            className="ms-name-input"
            value={nameDraft}
            onFocus={() => {
              isEditingRef.current = true;
            }}
            onCompositionStart={() => {
              isComposingRef.current = true;
            }}
            onCompositionEnd={(e) => {
              isComposingRef.current = false;
              const next = e.currentTarget.value.slice(0, 14);
              setNameDraft(next);
              if (next.trim()) {
                setPlayerName(next);
              }
            }}
            onChange={(e) => {
              if (isComposingRef.current) {
                setNameDraft(e.target.value);
                return;
              }
              const next = e.target.value.slice(0, 14);
              setNameDraft(next);
              if (next.trim()) {
                setPlayerName(next);
              }
            }}
            onBlur={() => {
              isEditingRef.current = false;
              isComposingRef.current = false;
              commitName(nameDraft);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !isComposingRef.current && !e.nativeEvent.isComposing) {
                commitName(nameDraft);
                e.currentTarget.blur();
              }
            }}
            title="点击修改角色昵称"
          />
          <div className="ms-job-tabs">
            {JOB_LIST.map((j) => (
              <button
                key={j}
                type="button"
                className={`ms-job-pill ${job === j ? 'active' : ''}`}
                title={`${JOB_META[j].title} · ${JOB_META[j].movementHint}`}
                onClick={() => {
                  audioManager.playSfx('tab_switch');
                  setJob(j);
                }}
              >
                {JOB_META[j].name}
              </button>
            ))}
          </div>
        </div>

        <div className="ms-action-dock">
          <button type="button" className="ms-btn amber" onClick={() => openModal('cashshop')}>
            🛍️ 现金商城 / 衣柜
          </button>
          <button type="button" className="ms-btn primary" onClick={() => openModal('salon')}>
            ✂️ 美发整形屋
          </button>
          <button type="button" className="ms-btn amber" onClick={() => openModal('gacha')}>
            🎰 百宝箱扭蛋
          </button>
          <button
            type="button"
            className={`ms-btn ${isSitting ? 'active' : ''}`}
            onClick={() => {
              audioManager.playSfx('bt_click');
              toggleSitting();
            }}
          >
            🪑 {isSitting ? '起身 (C)' : '坐椅子 (C)'}
          </button>
          <button type="button" className="ms-btn primary" onClick={() => openModal('worldmap')} title="快捷键 M">
            🗺️ 世界地图
          </button>
          <button type="button" className="ms-btn" onClick={toggleHudHidden} title="快捷键 H">
            📷 纯净拍照
          </button>
          <button type="button" className="ms-btn" onClick={() => openModal('help')}>
            ⌨️ 键位
          </button>
        </div>
      </div>

      <div className="ms-hud-row">
        <div className="ms-expr-strip">
          <span style={{ fontSize: 11, color: '#93c5fd', fontWeight: 700, marginRight: 2 }}>
            表情:
          </span>
          {EXPRESSION_SLOTS.map((ex) => (
            <button
              key={ex.key}
              type="button"
              className="ms-expr-btn"
              onClick={() => triggerExpression(ex.key)}
            >
              {ex.numKey} {ex.label}
            </button>
          ))}
        </div>

        <div className="ms-key-hint">
          方向键移动/爬梯 · <b>Space/Alt</b> 跳 · <b>↓+跳</b> 下跳 · <b>X/Ctrl</b> 普攻 ·{' '}
          <b>W/Shift</b> {JOB_META[job].skillName}
          {job === 'magician' ? ' · Q 瞬移' : ''} · <b>Z</b> 拾取 · <b>M</b> 世界地图
        </div>
      </div>
    </div>
  );
}
