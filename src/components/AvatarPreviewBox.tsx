import { useEffect, useRef, useState } from 'react';
import { PreviewScene } from '../engine/PreviewScene';
import type { AvatarAppearance, CharacterPose, FaceExpression } from '../types/game';

interface AvatarPreviewBoxProps {
  appearance: AvatarAppearance;
  defaultPose?: CharacterPose;
}

const PREVIEW_POSES: { key: CharacterPose; label: string }[] = [
  { key: 'stand1', label: '站立' },
  { key: 'walk1', label: '走路' },
  { key: 'jump', label: '跳跃' },
  { key: 'sit', label: '坐椅' },
  { key: 'swingO1', label: '攻击' },
];

const PREVIEW_EXPRS: { key: FaceExpression; label: string }[] = [
  { key: 'default', label: '默认' },
  { key: 'smile', label: '笑' },
  { key: 'wink', label: '眨眼' },
  { key: 'cheers', label: '开心' },
  { key: 'cry', label: '哭' },
];

export function AvatarPreviewBox({ appearance, defaultPose = 'stand1' }: AvatarPreviewBoxProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<PreviewScene | null>(null);
  const [pose, setPose] = useState<CharacterPose>(defaultPose);
  const [expr, setExpr] = useState<FaceExpression>('default');
  const [facing, setFacing] = useState<-1 | 1>(-1);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const scene = new PreviewScene(el);
    sceneRef.current = scene;
    void scene.init(appearance, pose, expr);

    return () => {
      scene.destroy();
      sceneRef.current = null;
    };
    // Mount once per modal lifecycle; updates go through updatePreview below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    sceneRef.current?.updatePreview(appearance, pose, expr, facing);
  }, [appearance, pose, expr, facing]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div className="ms-preview-stage" ref={hostRef} />
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', justifyContent: 'center' }}>
        {PREVIEW_POSES.map((p) => (
          <button
            key={p.key}
            type="button"
            className={`ms-btn ${pose === p.key ? 'primary' : ''}`}
            style={{ padding: '3px 7px', fontSize: 11 }}
            onClick={() => setPose(p.key)}
          >
            {p.label}
          </button>
        ))}
        <button
          type="button"
          className="ms-btn"
          style={{ padding: '3px 7px', fontSize: 11 }}
          onClick={() => setFacing((f) => (f === -1 ? 1 : -1))}
        >
          转身
        </button>
      </div>
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', justifyContent: 'center' }}>
        {PREVIEW_EXPRS.map((e) => (
          <button
            key={e.key}
            type="button"
            className={`ms-btn ${expr === e.key ? 'amber' : ''}`}
            style={{ padding: '2px 7px', fontSize: 11 }}
            onClick={() => setExpr(e.key)}
          >
            {e.label}
          </button>
        ))}
      </div>
    </div>
  );
}
