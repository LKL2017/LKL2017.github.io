/** The incoming scene owns the continuous galaxy once the edge starts.
 * Its public reveal input morphs only selected stars; no second sky or full-screen blend. */
export function starToButterflies(to: string, progress: number) {
  return [{ id: to, q: 0, opacity: 1, reveal: progress }];
}
