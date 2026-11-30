import { useEffect } from 'react';
import { useGameStore } from '../store/useGameStore';

export function MegaphoneBanner() {
  const megaphones = useGameStore((s) => s.megaphones);
  const pruneMegaphones = useGameStore((s) => s.pruneMegaphones);

  useEffect(() => {
    if (megaphones.length === 0) return;
    const timer = window.setInterval(pruneMegaphones, 1500);
    return () => window.clearInterval(timer);
  }, [megaphones.length, pruneMegaphones]);

  if (megaphones.length === 0) return null;

  return (
    <div className="ms-megaphone-stack">
      {megaphones.map((m) => (
        <div key={m.id} className={`ms-megaphone-item ${m.style}`}>
          📣 {m.text}
        </div>
      ))}
    </div>
  );
}
