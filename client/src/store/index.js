import { configureStore } from '@reduxjs/toolkit';
import { api } from './api.js';
import { cartReducer, loadCart, saveCart } from './cart.js';

export const store = configureStore({
  reducer: { [api.reducerPath]: api.reducer, cart: cartReducer },
  middleware: (defaults) => defaults().concat(api.middleware),
  preloadedState: { cart: loadCart() },
});

let last = store.getState().cart;
store.subscribe(() => {
  const { cart } = store.getState();
  if (cart !== last) saveCart(cart);
  last = cart;
});
