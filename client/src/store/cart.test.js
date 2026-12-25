import { expect, test } from 'vitest';
import { addDish, cartCount, cartReducer, cartTotal, emptyCart, keepCart, loadCart, removeOne, startOver } from './cart.js';

const dosa = { restaurant: { slug: 'dosa', name: 'Dosa' }, dish: { _id: 'a', name: 'Masala', price: 9900, veg: true } };
const pizza = { restaurant: { slug: 'pizza', name: 'Pizza' }, dish: { _id: 'b', name: 'Margherita', price: 32900, veg: true } };
const run = (...actions) => actions.reduce(cartReducer, emptyCart);

test('adds, counts, totals and empties', () => {
  const cart = run(addDish(dosa), addDish(dosa));
  expect([cartCount(cart), cartTotal(cart)]).toEqual([2, 19800]);
  expect([removeOne('a'), removeOne('a')].reduce(cartReducer, cart)).toEqual(emptyCart);
});
test('a dish from another kitchen asks before replacing the cart', () => {
  const clash = run(addDish(dosa), addDish(pizza));
  expect(Object.keys(clash.items)).toEqual(['a']);
  expect(cartReducer(clash, keepCart()).restaurant.slug).toBe('dosa');
  const fresh = cartReducer(clash, startOver());
  expect(fresh).toMatchObject({ restaurant: { slug: 'pizza' }, clash: null });
  expect(Object.keys(fresh.items)).toEqual(['b']);
});
test('damaged or blocked storage gives an empty cart', () => {
  expect(loadCart({ getItem: () => '{oops' })).toEqual(emptyCart);
  expect(loadCart({ getItem: () => { throw new Error('blocked'); } })).toEqual(emptyCart);
});
