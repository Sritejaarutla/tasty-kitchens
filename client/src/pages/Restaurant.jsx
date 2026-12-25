import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Loading, Problem, Stepper } from '../components/Bits.jsx';
import { Dish, Veg } from '../components/Dish.jsx';
import { money } from '../format.js';
import { errorText, useMeQuery, useRestaurantQuery, useSetAvailableMutation } from '../store/api.js';

export function Restaurant() {
  const { slug } = useParams();
  const { data: place, error, isLoading } = useRestaurantQuery(slug, { refetchOnMountOrArgChange: true });
  const { data: user } = useMeQuery();
  const [setAvailable] = useSetAvailableMutation();
  const [vegOnly, setVegOnly] = useState(false);
  if (isLoading) return <Loading />;
  if (error) return <Problem text={errorText(error)} />;

  const menu = place.menu.filter((d) => !vegOnly || d.veg);
  const sections = [...new Set(menu.map((d) => d.section))];
  return (
    <>
      <section className="banner" style={{ background: place.color }}>
        <div>
          <h1>{place.name}</h1>
          <p>{place.tagline}</p>
          <p>{place.rating?.toFixed(1)} from {place.ratingCount} ratings, {place.minutes} min, {money(place.deliveryFee)} delivery</p>
        </div>
        <div className="banner-art">{place.art.map((a, i) => <Dish key={i} art={a} size={170} />)}</div>
      </section>
      <div className="page">
        <nav className="tools sections" aria-label="Menu sections">
          {sections.map((s) => <a key={s} href={`#${s}`}>{s}</a>)}
          {!place.pureVeg && (
            <label className="check"><input type="checkbox" checked={vegOnly} onChange={(e) => setVegOnly(e.target.checked)} />Veg only</label>
          )}
        </nav>
        {sections.map((section) => (
          <section key={section} id={section} className="menu">
            <h2>{section}</h2>
            <ul>
              {menu.filter((d) => d.section === section).map((dish) => (
                <li key={dish._id} className={dish.available ? '' : 'sold'}>
                  <Dish art={dish.art} />
                  <div>
                    <h3><Veg veg={dish.veg} />{dish.name}</h3>
                    <p>{dish.description}</p>
                    <strong>{money(dish.price)}</strong>
                  </div>
                  {user?.role === 'kitchen' ? (
                    <button className="btn quiet small" onClick={() => setAvailable({ slug, dish: dish._id, available: !dish.available })}>
                      {dish.available ? 'Mark sold out' : 'Back in stock'}
                    </button>
                  ) : dish.available
                    ? <Stepper restaurant={{ slug, name: place.name }} dish={dish} />
                    : <span>Sold out</span>}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
