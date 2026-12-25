import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { Loading, Problem } from '../components/Bits.jsx';
import { Route } from '../components/Route.jsx';
import { useLiveOrder } from '../components/useLive.js';
import { money, STATUS, STEPS, time, when } from '../format.js';
import {
  errorText, useCancelOrderMutation, useDemoPayMutation, useOrderQuery, useOrdersQuery, usePayMutation, useRateOrderMutation,
} from '../store/api.js';

export function Orders() {
  const { data: orders, error, isLoading, refetch } = useOrdersQuery(undefined, { refetchOnMountOrArgChange: true });
  if (isLoading) return <Loading />;
  if (error) return <Problem text={errorText(error)} retry={refetch} />;
  if (!orders.length) return <div className="note"><h1>No orders yet</h1><p>Your first one will show up here.</p><Link className="btn" to="/">Find food</Link></div>;
  return (
    <div className="page">
      <h1>Your orders</h1>
      <ul className="history">
        {orders.map((o) => (
          <li key={o.id}><Link to={`/orders/${o.id}`}>
            <strong>{o.restaurantName}</strong><span>{o.items.map((i) => `${i.qty} × ${i.name}`).join(', ')}</span>
            <span>{when(o.createdAt)}</span><b>{money(o.total)}</b><em data-status={o.status}>{STATUS[o.status]}</em>
          </Link></li>
        ))}
      </ul>
    </div>
  );
}

const PAYMENT = {
  cash: { pending: 'Pay the rider in cash', paid: 'Paid in cash' },
  card: { pending: 'Not paid', paid: 'Paid by card', refunding: 'Your refund is on its way', refunded: 'Refunded to your card' },
};

export function Order() {
  const { id } = useParams();
  const { data: order, error, isLoading } = useOrderQuery(id, { refetchOnMountOrArgChange: true });
  const open = !!order && !['delivered', 'cancelled'].includes(order.status);
  const online = useLiveOrder(id, open);
  const [cancel, cancelling] = useCancelOrderMutation();
  const [pay, paying] = usePayMutation();
  const [rate, rating] = useRateOrderMutation();
  const navigate = useNavigate();
  if (isLoading) return <Loading />;
  if (error) return <Problem text={errorText(error)} />;

  const { status, timeline } = order;
  const at = Object.fromEntries(timeline.map((t) => [t.status, t.at]));
  const failed = cancelling.error || paying.error || rating.error;
  async function payNow() {
    const { data } = await pay(id);
    if (data?.payUrl.startsWith('https:')) window.location.assign(data.payUrl);
    else if (data) navigate(data.payUrl);
  }
  return (
    <div className="page tracking">
      <section>
        <h1 aria-live="polite">{STATUS[status]}</h1>
        <p>{order.restaurantName}, ordered {when(order.createdAt)}</p>
        {open && !online && <p className="error" role="status">Live updates paused. Reconnecting…</p>}
        {status === 'cancelled' ? null : status === 'awaiting_payment' ? (
          <p>The kitchen starts as soon as the payment goes through.</p>
        ) : (
          <>
            <Route progress={order.rider ?? 0} riding={status === 'on_the_way'} />
            <ol className="steps">
              {STEPS.map((s) => <li key={s} className={at[s] ? 'done' : ''} aria-current={s === status ? 'step' : undefined}>{STATUS[s]}<span>{at[s] && time(at[s])}</span></li>)}
            </ol>
          </>
        )}
        <div className="actions">
          {status === 'awaiting_payment' && <button className="btn" onClick={payNow} disabled={paying.isLoading}>Pay {money(order.total)}</button>}
          {['awaiting_payment', 'placed'].includes(status) && <button className="btn quiet" onClick={() => cancel(id)} disabled={cancelling.isLoading}>Cancel order</button>}
        </div>
        {status === 'delivered' && (
          <fieldset className="stars"><legend>{order.rating ? 'Thanks for rating' : 'How was it?'}</legend>
            {[1, 2, 3, 4, 5].map((n) => <button key={n} aria-label={`${n} out of 5`} aria-pressed={order.rating === n} disabled={rating.isLoading}
              className={n <= (order.rating ?? 0) ? 'on' : ''} onClick={() => rate({ id, value: n })}>★</button>)}
          </fieldset>
        )}
        {failed && <p className="error" role="alert">{errorText(failed)}</p>}
      </section>
      <aside className="panel">
        <h2>Bill</h2>
        <dl className="bill">
          {order.items.map((i) => <div key={i.dish}><dt>{i.qty} × {i.name}</dt><dd>{money(i.price * i.qty)}</dd></div>)}
          <div><dt>Delivery</dt><dd>{money(order.deliveryFee)}</dd></div>
          <div><dt>Taxes</dt><dd>{money(order.tax)}</dd></div>
          <div className="sum"><dt>Total</dt><dd>{money(order.total)}</dd></div>
        </dl>
        {!(status === 'cancelled' && order.payment.status === 'pending') && <p>{PAYMENT[order.payment.method][order.payment.status]}</p>}
        <h2>Delivering to</h2>
        <p>{order.address.name}, {order.address.phone}<br />{order.address.line}, {order.address.area}</p>
        {order.address.note && <p>Note: {order.address.note}</p>}
      </aside>
    </div>
  );
}

/** Stands in for Stripe's payment page when no Stripe key is set. Takes no card details. */
export function DemoPay() {
  const { id } = useParams();
  const { data: order, error, isLoading } = useOrderQuery(id);
  const [pay, paying] = useDemoPayMutation();
  const [done, setDone] = useState(false);
  if (isLoading) return <Loading />;
  if (error) return <Problem text={errorText(error)} />;
  if (done || order.status !== 'awaiting_payment') return <Navigate to={`/orders/${id}`} replace />;
  return (
    <div className="page narrow">
      <h1>Demo payment</h1>
      <p>This is a pretend payment page, so no card is needed and no money moves. Add a Stripe key to take real payments.</p>
      <p className="amount">{money(order.total)}</p>
      {paying.error && <p className="error" role="alert">{errorText(paying.error)}</p>}
      <button className="btn" disabled={paying.isLoading} onClick={() => pay(id).unwrap().then(() => setDone(true), () => {})}>Pretend to pay</button>
      <Link className="btn quiet" to={`/orders/${id}`}>Go back without paying</Link>
    </div>
  );
}
