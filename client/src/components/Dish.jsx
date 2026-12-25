import { memo } from 'react';

const ring = (n, r, draw, offset = 0) =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 + offset;
    return draw(60 + Math.cos(a) * r, 60 + Math.sin(a) * r, i, (a * 180) / Math.PI);
  });
const Plate = ({ fill = '#fff', inner = '#eef1ec' }) => (
  <><circle cx="60" cy="60" r="54" fill={fill} /><circle cx="60" cy="60" r="43" fill={inner} /></>
);
const Leaf = ({ x, y, turn = 0, fill = '#3f8f4f' }) => (
  <path transform={`translate(${x} ${y}) rotate(${turn})`} d="M-9 0Q0-8 9 0Q0 8-9 0z" fill={fill} />
);

/** Dishes drawn from above. One drawing per kind of food keeps every menu consistent. */
const dishes = {
  rice: (
    <><Plate fill="#2f4a3c" inner="#f6d879" />
      {ring(26, 30, (x, y, i, t) => <ellipse key={i} cx={x + ((i * 7) % 11) - 5} cy={y + ((i * 5) % 13) - 6} rx="6" ry="1.9" transform={`rotate(${t * 3} ${x} ${y})`} fill={i % 4 ? '#fff6d8' : '#e8912d'} />)}
      {ring(3, 14, (x, y, i, t) => <ellipse key={i} cx={x} cy={y} rx="12" ry="8" transform={`rotate(${t} ${x} ${y})`} fill="#a5502a" />, 0.5)}
      <Leaf x="60" y="60" turn="30" /><Leaf x="84" y="44" turn="-40" /></>
  ),
  curry: (
    <><Plate fill="#5b3a29" inner="#d9662b" />
      <path d="M30 58q14-22 34-10t26-6" stroke="#ffe3b3" strokeWidth="5" fill="none" strokeLinecap="round" />
      {ring(5, 20, (x, y, i) => <rect key={i} x={x - 8} y={y - 7} width="16" height="14" rx="4" transform={`rotate(${i * 31} ${x} ${y})`} fill="#f7c873" />)}
      <Leaf x="62" y="62" turn="20" /><Leaf x="52" y="70" turn="75" /></>
  ),
  kebab: (
    <><Plate />
      {[34, 60, 86].map((y, r) => (
        <g key={y}><path d={`M14 ${y}h92`} stroke="#9b8b78" strokeWidth="2.5" />
          {[30, 50, 70, 90].map((x, i) => <rect key={x} x={x - 9} y={y - 9} width="18" height="18" rx="5" fill={(i + r) % 3 === 2 ? '#4f9d55' : '#c8512b'} />)}</g>
      ))}</>
  ),
  fritter: (
    <><Plate fill="#e5ece4" inner="#fff" />
      {ring(5, 24, (x, y, i) => <g key={i}><circle cx={x} cy={y} r="13" fill="#d98a2b" /><circle cx={x} cy={y} r="5" fill="#8f4f17" /></g>)}
      <circle cx="60" cy="60" r="11" fill="#4f9d55" /><circle cx="60" cy="60" r="7" fill="#7cc46f" /></>
  ),
  bowl: (
    <><circle cx="60" cy="60" r="50" fill="#3b6f8f" /><circle cx="60" cy="60" r="41" fill="#f7edd0" />
      <path d="M36 62a24 24 0 0 0 48 0" fill="none" stroke="#e6d3a1" strokeWidth="5" strokeLinecap="round" />
      {ring(7, 22, (x, y, i) => <circle key={i} cx={x} cy={y} r="3" fill={i % 2 ? '#c8512b' : '#4f9d55'} />)}<Leaf x="60" y="54" turn="-20" /></>
  ),
  sweet: (
    <><Plate fill="#7b2d43" inner="#fff3dc" />
      {ring(4, 17, (x, y, i) => <g key={i}><circle cx={x} cy={y} r="14" fill="#a34a21" /><circle cx={x - 4} cy={y - 4} r="4" fill="#dd8b4f" /></g>)}
      {ring(8, 34, (x, y, i, t) => <ellipse key={i} cx={x} cy={y} rx="4" ry="2" transform={`rotate(${t} ${x} ${y})`} fill="#86b35a" />)}</>
  ),
  dosa: (
    <><Plate fill="#4f9d55" inner="#67b56b" />
      <path d="M12 76L88 30q14 4 16 18L30 94q-16-2-18-18z" fill="#e2a03f" /><path d="M20 78L94 36M26 86L100 44" stroke="#bf7a22" strokeWidth="2.5" />
      <circle cx="40" cy="36" r="13" fill="#fff" /><circle cx="40" cy="36" r="9" fill="#f3f0dc" /><circle cx="86" cy="86" r="13" fill="#fff" /><circle cx="86" cy="86" r="9" fill="#d9662b" /></>
  ),
  idli: (
    <><Plate fill="#e5ece4" inner="#4f9d55" />
      {ring(5, 24, (x, y, i) => <g key={i}><circle cx={x} cy={y} r="14" fill="#fffdf5" /><path d={`M${x - 8} ${y}q8-6 16 0`} stroke="#ded7c0" strokeWidth="2" fill="none" /></g>)}
      <circle cx="60" cy="60" r="10" fill="#c8512b" /></>
  ),
  drink: (
    <><circle cx="60" cy="60" r="50" fill="#fff" /><circle cx="60" cy="60" r="32" fill="#d9e6e0" /><circle cx="60" cy="60" r="27" fill="#b0713a" />
      <path d="M46 60q7-13 14 0t14 0" stroke="#f3dfc0" strokeWidth="5" fill="none" strokeLinecap="round" /><path d="M66 62L98 18" stroke="#d9573c" strokeWidth="5" strokeLinecap="round" /></>
  ),
  bread: (
    <><Plate />
      <path d="M26 66q-4-30 28-34 38-2 42 28-2 26-34 28-32 2-36-22z" fill="#eec07a" />
      {[[46, 50, 7], [70, 46, 5], [62, 68, 8], [82, 64, 5], [42, 70, 4]].map(([x, y, r]) => <circle key={x} cx={x} cy={y} r={r} fill="#b9752f" opacity=".75" />)}
      <Leaf x="58" y="56" turn="40" /><Leaf x="76" y="56" turn="-30" /></>
  ),
  noodles: (
    <><circle cx="60" cy="60" r="52" fill="#24323f" /><circle cx="60" cy="60" r="43" fill="#e9b04e" />
      {[34, 26, 18, 10].map((r, i) => <circle key={r} cx={60 + (i % 2) * 4} cy={60 - (i % 2) * 3} r={r} fill="none" stroke={i % 2 ? '#f8d68a' : '#c98526'} strokeWidth="4" strokeDasharray={`${r * 3} ${r * 0.7}`} />)}
      <Leaf x="46" y="44" turn="50" /><Leaf x="76" y="72" turn="-20" /><circle cx="74" cy="46" r="6" fill="#c8512b" /></>
  ),
  pizza: (
    <><circle cx="60" cy="60" r="54" fill="#c98526" /><circle cx="60" cy="60" r="46" fill="#f6cf6a" />
      {ring(7, 29, (x, y, i) => <circle key={i} cx={x} cy={y} r="8" fill="#c8402b" />)}<circle cx="60" cy="60" r="8" fill="#c8402b" />
      {ring(5, 18, (x, y, i, t) => <Leaf key={i} x={x} y={y} turn={t} />, 0.3)}
      {[0, 45, 90, 135].map((a) => <path key={a} d="M6 60h108" transform={`rotate(${a} 60 60)`} stroke="#b9752f" strokeWidth="1.6" />)}</>
  ),
  burger: (
    <><Plate fill="#d9e6e0" inner="#fff" /><circle cx="60" cy="60" r="35" fill="#5fae57" /><circle cx="60" cy="60" r="31" fill="#d98a2b" />
      <path d="M36 50a26 26 0 0 1 30-14" stroke="#f0b765" strokeWidth="6" fill="none" strokeLinecap="round" />
      {ring(9, 19, (x, y, i, t) => <ellipse key={i} cx={x} cy={y} rx="3.4" ry="1.9" transform={`rotate(${t} ${x} ${y})`} fill="#fff3dc" />)}<ellipse cx="60" cy="60" rx="3.4" ry="1.9" fill="#fff3dc" /></>
  ),
  fries: (
    <><Plate fill="#d9573c" inner="#fff" />
      {Array.from({ length: 13 }, (_, i) => <rect key={i} x={30 + (i % 5) * 13} y={26 + (i % 3) * 11} width="8" height="46" rx="2" transform={`rotate(${((i * 37) % 70) - 35} 60 60)`} fill={i % 2 ? '#f6b93b' : '#ffd166'} />)}</>
  ),
  salad: (
    <><circle cx="60" cy="60" r="52" fill="#8a5a36" /><circle cx="60" cy="60" r="44" fill="#a7cf74" />
      {ring(9, 28, (x, y, i, t) => <path key={i} transform={`translate(${x} ${y}) rotate(${t})`} d="M-14 0Q0-13 14 0Q0 13-14 0z" fill={i % 2 ? '#4f9d55' : '#76b852'} />)}
      {ring(5, 17, (x, y, i) => <circle key={i} cx={x} cy={y} r="7" fill={i % 2 ? '#e4572e' : '#fff3dc'} />, 0.6)}<circle cx="60" cy="60" r="7" fill="#f6b93b" /></>
  ),
};

export const Dish = memo(function Dish({ art, size = 96 }) {
  return <svg className="dish" viewBox="0 0 120 120" width={size} height={size} aria-hidden="true">{dishes[art]}</svg>;
});

export const Veg = ({ veg }) => (
  <svg className="veg" viewBox="0 0 16 16" width="16" height="16" role="img" aria-label={veg ? 'Vegetarian' : 'Not vegetarian'}>
    <rect x="1" y="1" width="14" height="14" rx="2" fill="#fff" stroke={veg ? '#1b7f3b' : '#a3341f'} strokeWidth="1.6" />
    {veg ? <circle cx="8" cy="8" r="3.4" fill="#1b7f3b" /> : <path d="M8 4l4 7H4z" fill="#a3341f" />}
  </svg>
);
