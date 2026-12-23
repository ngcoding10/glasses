// Test mode: you hold things up and say whether the first guess was right. Pure counting, so it can be tested on its own.
// Rows live in store.score: { t, said, truth, top, sec }. said is null when it never came up with a name.
export const isRight = r => r.said != null && r.said === r.truth;
export function summary(rows) {
  const n = rows.length, right = rows.filter(isRight).length, top = rows.filter(r => isRight(r) || r.top?.includes(r.truth)).length, none = rows.filter(r => r.said == null).length;
  const s = rows.filter(r => r.said != null && r.sec > 0).map(r => r.sec).sort((a, b) => a - b), pc = x => n ? Math.round(100 * x / n) : 0;
  return { n, right, top, none, rightPc: pc(right), topPc: pc(top), sec: s.length ? s[s.length >> 1] : null };
}
export function text(rows) {
  const s = summary(rows); if (!s.n) return 'No items scored yet.';
  return `${s.right} of ${s.n} right (${s.rightPc}%). Right answer in the top three ${s.topPc}% of the time.${s.none ? ` No answer ${s.none} ${s.none === 1 ? 'time' : 'times'}.` : ''}${s.sec ? ` Usually took ${s.sec.toFixed(1)} seconds.` : ''}`;
}
