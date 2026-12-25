// The streets are drawn, not real: a rider's true position would come from their phone.
const path = [[70, 210], [70, 130], [210, 130], [210, 70], [390, 70], [390, 170], [530, 170], [530, 90]];
const lengths = path.slice(1).map(([x, y], i) => Math.hypot(x - path[i][0], y - path[i][1]));
const total = lengths.reduce((a, b) => a + b);

export function pointAt(share) {
  let left = Math.min(Math.max(share, 0), 1) * total;
  for (let i = 0; i < lengths.length; i++) {
    if (left <= lengths[i]) {
      const [[x1, y1], [x2, y2]] = [path[i], path[i + 1]];
      const t = left / lengths[i];
      return [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t];
    }
    left -= lengths[i];
  }
  return path.at(-1);
}
const d = `M${path.map((p) => p.join(' ')).join('L')}`;

export function Route({ progress, riding }) {
  const [x, y] = pointAt(progress);
  return (
    <svg className="route" viewBox="0 0 600 260" role="img" aria-label={riding ? `The rider has covered ${Math.round(progress * 100)}% of the way` : 'Route from the kitchen to you'}>
      <rect width="600" height="260" fill="#e4ede2" />
      <path d="M0 190q150-30 260 14t340-24v80H0z" fill="#bfdfe8" /><path d="M250 90h110v60H250z" fill="#b9dba9" />
      <g stroke="#fff" strokeWidth="13">{[70, 210, 390, 530].map((v) => <path key={v} d={`M${v} 0v260`} />)}{[70, 130, 170].map((v) => <path key={v} d={`M0 ${v}h600`} />)}</g>
      <path d={d} fill="none" stroke="#9db8a4" strokeWidth="6" strokeLinejoin="round" />
      <path d={d} fill="none" stroke="#1c5d3a" strokeWidth="6" strokeLinejoin="round" pathLength="1" strokeDasharray="1" strokeDashoffset={1 - progress} className="covered" />
      <g transform="translate(70 210)"><circle r="17" fill="#1c5d3a" /><path d="M-9 0h18a9 7 0 0 1-18 0z" fill="#ffc940" /></g>
      <g transform="translate(530 90)"><circle r="17" fill="#c8402b" /><path d="M-8 1L0-8 8 1V8H-8z" fill="#fff" /></g>
      {riding && <g className="rider" style={{ transform: `translate(${x}px, ${y}px)` }}><circle r="14" fill="#ffc940" stroke="#17301f" strokeWidth="3" /><path d="M-6 3l5-8 7 8" fill="none" stroke="#17301f" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" /></g>}
    </svg>
  );
}
