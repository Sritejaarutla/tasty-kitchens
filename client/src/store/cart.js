import { createSlice } from '@reduxjs/toolkit';

const KEY = 'tasty-kitchens-cart';
const MAX = 20;
export const emptyCart = { restaurant: null, items: {}, clash: null };

const add = (state, { restaurant, dish }) => {
  state.restaurant = restaurant;
  const { _id, name, price, veg } = dish;
  state.items[_id] ??= { name, price, veg, qty: 0 };
  state.items[_id].qty = Math.min(state.items[_id].qty + 1, MAX);
};

const slice = createSlice({
  name: 'cart',
  initialState: emptyCart,
  reducers: {
    /** An order comes from one kitchen, so a dish from another one asks first. */
    addDish(state, { payload }) {
      if (state.restaurant && state.restaurant.slug !== payload.restaurant.slug) state.clash = payload;
      else add(state, payload);
    },
    startOver(state) {
      const next = { restaurant: null, items: {}, clash: null };
      if (state.clash) add(next, state.clash);
      return next;
    },
    keepCart(state) {
      state.clash = null;
    },
    removeOne(state, { payload: id }) {
      if (!state.items[id]) return;
      state.items[id].qty -= 1;
      if (state.items[id].qty < 1) delete state.items[id];
      if (!Object.keys(state.items).length) state.restaurant = null;
    },
    clearCart: () => emptyCart,
  },
});

export const { addDish, startOver, keepCart, removeOne, clearCart } = slice.actions;
export const cartReducer = slice.reducer;
export const cartCount = (cart) => Object.values(cart.items).reduce((n, i) => n + i.qty, 0);
export const cartTotal = (cart) => Object.values(cart.items).reduce((n, i) => n + i.qty * i.price, 0);

export function loadCart(storage = globalThis.localStorage) {
  try {
    const saved = JSON.parse(storage.getItem(KEY));
    if (saved?.restaurant?.slug && saved.items) return { ...emptyCart, restaurant: saved.restaurant, items: saved.items };
  } catch {
    // Storage can be blocked or hold something old: start with an empty cart.
  }
  return emptyCart;
}
export function saveCart({ restaurant, items }, storage = globalThis.localStorage) {
  try {
    storage.setItem(KEY, JSON.stringify({ restaurant, items }));
  } catch {
    // The cart still works for this visit.
  }
}
