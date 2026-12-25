import { useEffect, useRef } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { money } from '../format.js';
import { useMeQuery, useSignOutMutation } from '../store/api.js';
import { cartCount, cartTotal, clearCart, keepCart, startOver } from '../store/cart.js';

export function Header() {
  const { data: user, isLoading } = useMeQuery();
  const [signOut] = useSignOutMutation();
  const dispatch = useDispatch();
  const count = useSelector((s) => cartCount(s.cart));
  function leave() {
    signOut().unwrap().then(() => {
      dispatch(clearCart());
      window.location.assign('/');
    }, () => {});
  }
  return (
    <header className="top">
      <Link to="/" className="brand"><img src="/icon.svg" alt="" width="32" height="32" /><span>Tasty Kitchens</span></Link>
      <nav>
        {user?.role === 'kitchen' && <NavLink to="/kitchen">Kitchen</NavLink>}
        {user && <NavLink to="/orders">Orders</NavLink>}
        <NavLink to="/checkout">Cart{count > 0 && <b className="count">{count}</b>}</NavLink>
        {!isLoading && (user
          ? <button className="link" onClick={leave}>Sign out</button>
          : <Link className="btn small" to="/sign-in">Sign in</Link>)}
      </nav>
    </header>
  );
}

export function CartBar() {
  const cart = useSelector((s) => s.cart);
  const { pathname } = useLocation();
  const count = cartCount(cart);
  if (!count || !(pathname === '/' || pathname.startsWith('/r/'))) return null;
  return (
    <Link className="cartbar" to="/checkout">
      <span>{count} {count === 1 ? 'item' : 'items'} from {cart.restaurant.name}</span>
      <strong>{money(cartTotal(cart))}, view cart</strong>
    </Link>
  );
}

export function ClashDialog() {
  const { clash, restaurant } = useSelector((s) => s.cart);
  const dispatch = useDispatch();
  const ref = useRef(null);
  useEffect(() => {
    if (clash) ref.current.showModal();
    else ref.current.close();
  }, [clash]);
  return (
    <dialog ref={ref} onCancel={(e) => { e.preventDefault(); dispatch(keepCart()); }} aria-labelledby="clash">
      <h2 id="clash">Start a new cart?</h2>
      <p>Your cart has food from {restaurant?.name}. Adding {clash?.dish.name} from {clash?.restaurant.name} will empty it first.</p>
      <div className="actions">
        <button className="btn" onClick={() => dispatch(startOver())}>Start a new cart</button>
        <button className="btn quiet" onClick={() => dispatch(keepCart())}>Keep my cart</button>
      </div>
    </dialog>
  );
}
