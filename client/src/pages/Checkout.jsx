import { nanoid } from '@reduxjs/toolkit';
import { useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useNavigate } from 'react-router-dom';
import { Stepper } from '../components/Bits.jsx';
import { Veg } from '../components/Dish.jsx';
import { money } from '../format.js';
import { errorText, useConfigQuery, useMeQuery, useOrdersQuery, usePlaceOrderMutation, useQuoteQuery } from '../store/api.js';
import { cartTotal, clearCart } from '../store/cart.js';

export function Checkout() {
  const cart = useSelector((s) => s.cart);
  const { data: user } = useMeQuery();
  const { data: config } = useConfigQuery();
  const { data: past, isLoading: loadingPast } = useOrdersQuery(undefined, { skip: !user });
  const entries = Object.entries(cart.items);
  const items = entries.map(([dish, { qty }]) => ({ dish, qty }));
  const quote = useQuoteQuery({ restaurant: cart.restaurant?.slug, items }, { skip: !user || !items.length, refetchOnMountOrArgChange: true });
  const [place, placing] = usePlaceOrderMutation();
  const [method, setMethod] = useState('cash');
  const attempt = useRef({});
  const dispatch = useDispatch();
  const navigate = useNavigate();

  if (!entries.length) {
    return <div className="note"><h1>Your cart is empty</h1><p>Add a dish and it will show up here.</p><Link className="btn" to="/">Find food</Link></div>;
  }
  const last = past?.[0]?.address;
  const bill = quote.currentData;

  async function submit(e) {
    e.preventDefault();
    const { name, phone, line, area, note } = Object.fromEntries(new FormData(e.target));
    const body = { restaurant: cart.restaurant.slug, items, method, address: { name, phone, line, area, note } };
    // Pressing the button again after a lost connection repeats the same
    // request, so the server returns the first order. Any edit starts a new one.
    const key = JSON.stringify(body);
    if (attempt.current.key !== key) attempt.current = { key, id: nanoid() };
    const result = await place({ ...body, requestId: attempt.current.id });
    if (result.error) return;
    const { order, payUrl } = result.data;
    if (payUrl?.startsWith('https:')) {
      dispatch(clearCart());
      window.location.assign(payUrl);
    } else {
      navigate(payUrl ?? `/orders/${order.id}`, { replace: true });
      dispatch(clearCart());
    }
  }
  const field = (name, label, props) => (
    <label>{label}<input name={name} defaultValue={last?.[name] ?? (name === 'name' ? user.name : '')} {...props} /></label>
  );
  return (
    <div className="page checkout">
      <section>
        <h1>Your order</h1>
        <p>From <Link to={`/r/${cart.restaurant.slug}`}>{cart.restaurant.name}</Link></p>
        <ul className="lines">
          {entries.map(([id, item]) => (
            <li key={id}><Veg veg={item.veg} /><span>{item.name}</span>
              <Stepper restaurant={cart.restaurant} dish={{ _id: id, ...item }} /><b>{money(item.price * item.qty)}</b></li>
          ))}
        </ul>
        <dl className="bill">
          <dt>Food</dt><dd>{money(bill?.subtotal ?? cartTotal(cart))}</dd>
          {bill && <><dt>Delivery</dt><dd>{money(bill.deliveryFee)}</dd><dt>Taxes</dt><dd>{money(bill.tax)}</dd><dt className="sum">To pay</dt><dd className="sum">{money(bill.total)}</dd></>}
        </dl>
        {!user && <p>Delivery and taxes are added after you sign in.</p>}
        {quote.error && <p className="error" role="alert">{errorText(quote.error)}</p>}
      </section>
      {!user ? (
        <section className="panel"><h2>Almost there</h2><p>Sign in so we know who is hungry. Your cart will be waiting.</p>
          <Link className="btn" to="/sign-in" state={{ from: '/checkout' }}>Sign in to order</Link></section>
      ) : loadingPast ? null : (
        <form className="panel" onSubmit={submit}>
          <h2>Deliver to</h2>
          {field('name', 'Name', { required: true, maxLength: 60, autoComplete: 'name' })}
          {field('phone', 'Mobile number', { required: true, type: 'tel', autoComplete: 'tel', placeholder: '98765 43210' })}
          {field('line', 'House and street', { required: true, maxLength: 200, autoComplete: 'street-address' })}
          {field('area', 'Area', { required: true, maxLength: 80, autoComplete: 'address-level2' })}
          <label>Note for the rider, if any<input name="note" maxLength="200" /></label>
          <fieldset><legend>Payment</legend>
            <label className="check"><input type="radio" name="method" checked={method === 'cash'} onChange={() => setMethod('cash')} />Cash on delivery</label>
            {config?.card && (
              <label className="check"><input type="radio" name="method" checked={method === 'card'} onChange={() => setMethod('card')} />
                {config.card === 'demo' ? 'Card (demo, no real money)' : 'Card, with Stripe'}</label>
            )}
          </fieldset>
          {placing.error && <p className="error" role="alert">{errorText(placing.error)}</p>}
          <button className="btn" disabled={placing.isLoading || !bill}>
            {placing.isLoading ? 'Placing your order…' : method === 'card' ? 'Continue to payment' : 'Place order'}
          </button>
        </form>
      )}
    </div>
  );
}
