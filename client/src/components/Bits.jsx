import { useDispatch, useSelector } from 'react-redux';
import { addDish, removeOne } from '../store/cart.js';

export const Loading = () => <p className="note" role="status">Loading…</p>;
export const Problem = ({ text, retry }) => (
  <div className="note" role="alert"><p>{text}</p>{retry && <button className="btn" onClick={retry}>Try again</button>}</div>
);

export function Stepper({ restaurant, dish }) {
  const qty = useSelector((s) => s.cart.items[dish._id]?.qty ?? 0);
  const dispatch = useDispatch();
  const add = () => dispatch(addDish({ restaurant, dish }));
  if (!qty) return <button className="btn quiet small" onClick={add} aria-label={`Add ${dish.name}`}>Add</button>;
  return (
    <div className="stepper">
      <button onClick={() => dispatch(removeOne(dish._id))} aria-label={`Remove one ${dish.name}`}>−</button>
      <span aria-live="polite">{qty}</span>
      <button onClick={add} disabled={qty >= 20} aria-label={`Add one more ${dish.name}`}>+</button>
    </div>
  );
}
