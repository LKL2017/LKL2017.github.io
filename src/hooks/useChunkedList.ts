import { useEffect, useRef, useState } from 'react';

/**
 * Progressively reveals large item lists in batches so opening Face (500+)
 * or Hair (190+) tabs never fires hundreds of eager HTTP image requests at once.
 */
export function useChunkedList<T>(items: readonly T[], resetKey: string, batchSize = 36) {
  const [visibleCount, setVisibleCount] = useState(batchSize);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setVisibleCount(batchSize);
  }, [resetKey, batchSize]);

  const hasMore = visibleCount < items.length;

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMore || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisibleCount((prev) => Math.min(items.length, prev + batchSize));
        }
      },
      { rootMargin: '180px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, items.length, batchSize]);

  return {
    visibleItems: items.slice(0, visibleCount),
    hasMore,
    totalCount: items.length,
    sentinelRef,
    showMore: () => setVisibleCount((prev) => Math.min(items.length, prev + batchSize)),
  };
}
