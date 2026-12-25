import { Loading, Problem } from '../components/Bits.jsx';
import { useLiveBoard } from '../components/useLive.js';
import { time } from '../format.js';
import { errorText, useAdvanceMutation, useBoardQuery } from '../store/api.js';

const COLUMNS = [
  ['placed', 'New', 'Accept'],
  ['accepted', 'Accepted', 'Start cooking'],
  ['preparing', 'Cooking', 'Hand to rider'],
  ['on_the_way', 'On the way', 'Mark delivered'],
];

export function Kitchen() {
  useLiveBoard();
  const { data: orders, error, isLoading, refetch } = useBoardQuery(undefined, { refetchOnMountOrArgChange: true });
  const [advance, moving] = useAdvanceMutation();
  if (isLoading) return <Loading />;
  if (error) return <Problem text={errorText(error)} retry={refetch} />;
  return (
    <div className="page">
      <h1>Kitchen board</h1>
      {moving.error && <p className="error" role="alert">{errorText(moving.error)}</p>}
      <div className="board">
        {COLUMNS.map(([status, title, action]) => {
          const list = orders.filter((o) => o.status === status);
          return (
            <section key={status}><h2>{title} ({list.length})</h2>
              {list.map((o) => (
                <article key={o.id}><strong>{o.restaurantName}</strong><small>{time(o.createdAt)}, {o.address.area}</small>
                  <ul>{o.items.map((i) => <li key={i.dish}>{i.qty} × {i.name}</li>)}</ul>
                  {o.address.note && <p>{o.address.note}</p>}
                  <button className="btn small" disabled={moving.isLoading} onClick={() => advance({ id: o.id, from: status })}>{action}</button>
                </article>
              ))}
            </section>
          );
        })}
      </div>
    </div>
  );
}
