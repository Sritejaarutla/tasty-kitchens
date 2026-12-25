import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Loading, Problem } from '../components/Bits.jsx';
import { Dish } from '../components/Dish.jsx';
import { money } from '../format.js';
import { errorText, useCuisinesQuery, useRestaurantsQuery } from '../store/api.js';

const Card = ({ place }) => (
  <Link className="place" to={`/r/${place.slug}`}>
    <div className="plates" style={{ background: place.color }}>
      {place.art.map((art, i) => <Dish key={i} art={art} size={i === 0 ? 150 : 104} />)}
    </div>
    <div className="place-head"><h2>{place.name}</h2><span className="score">{place.rating?.toFixed(1)}</span></div>
    <p>{place.matches.length ? `Serves ${place.matches.join(', ')}` : place.tagline}</p>
    <small>{place.minutes} min, {money(place.costForTwo)} for two, {place.area}</small>
  </Link>
);

export function Home() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const cuisine = params.get('cuisine') ?? '';
  const veg = params.get('veg') ?? '';
  const sort = params.get('sort') ?? 'rating';
  const [text, setText] = useState(q);
  const { data: cuisines = [] } = useCuisinesQuery();
  const { data: places, error, isLoading, refetch } = useRestaurantsQuery({ q, cuisine, veg, sort });

  const set = (name, value) => setParams((old) => {
    const next = new URLSearchParams(old);
    if (value) next.set(name, value);
    else next.delete(name);
    return next;
  }, { replace: true });
  // Searches shortly after typing stops, instead of on every letter.
  useEffect(() => {
    if (text.trim() === q) return undefined;
    const timer = setTimeout(() => set('q', text.trim()), 250);
    return () => clearTimeout(timer);
  });

  return (
    <>
      <section className="hello">
        <h1>What are you hungry for?</h1>
        <input type="search" value={text} onChange={(e) => setText(e.target.value)} maxLength="60"
          placeholder="Biryani, dosa, Madhapur…" aria-label="Search dishes, restaurants or areas" />
        <div className="chips" role="group" aria-label="Cuisine">
          {cuisines.map((c) => (
            <button key={c} aria-pressed={c === cuisine} onClick={() => set('cuisine', c === cuisine ? '' : c)}>{c}</button>
          ))}
        </div>
      </section>
      <div className="page">
        <div className="tools">
          <p aria-live="polite">{places && `${places.length} ${places.length === 1 ? 'kitchen' : 'kitchens'}`}</p>
          <label className="check"><input type="checkbox" checked={veg === '1'} onChange={(e) => set('veg', e.target.checked ? '1' : '')} />Pure veg</label>
          <label className="inline">Sort by
            <select value={sort} onChange={(e) => set('sort', e.target.value)}>
              <option value="rating">Rating</option><option value="fast">Fastest</option><option value="cheap">Price</option>
            </select>
          </label>
        </div>
        {isLoading && <Loading />}
        {error && <Problem text={errorText(error)} retry={refetch} />}
        {places && !error && (places.length
          ? <div className="places">{places.map((p) => <Card key={p.id} place={p} />)}</div>
          : (
            <div className="note">
              <p>No kitchen serves that yet. Try a dish like dosa, or clear the filters.</p>
              <button className="btn quiet" onClick={() => { setText(''); setParams({}); }}>Clear search and filters</button>
            </div>
          ))}
      </div>
    </>
  );
}
