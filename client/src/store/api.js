import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react';

export const api = createApi({
  baseQuery: fetchBaseQuery({ baseUrl: '/api' }),
  tagTypes: ['Session', 'Order', 'Restaurant', 'Board'],
  endpoints: (build) => ({
    config: build.query({ query: () => '/config' }),
    me: build.query({ query: () => '/auth/me', transformResponse: (r) => r.user, providesTags: ['Session'] }),
    signIn: build.mutation({
      query: ({ mode, ...body }) => ({ url: `/auth/${mode}`, method: 'POST', body }),
      invalidatesTags: (_r, error) => (error ? [] : ['Session', 'Order', 'Board']),
    }),
    signOut: build.mutation({ query: () => ({ url: '/auth/logout', method: 'POST' }) }),
    restaurants: build.query({ query: (params) => ({ url: '/restaurants', params }), transformResponse: (r) => r.restaurants, providesTags: ['Restaurant'] }),
    cuisines: build.query({ query: () => '/restaurants/cuisines', transformResponse: (r) => r.cuisines }),
    restaurant: build.query({ query: (slug) => `/restaurants/${slug}`, transformResponse: (r) => r.restaurant, providesTags: ['Restaurant'] }),
    quote: build.query({ query: (body) => ({ url: '/orders/quote', method: 'POST', body }) }),
    placeOrder: build.mutation({ query: (body) => ({ url: '/orders', method: 'POST', body }), invalidatesTags: ['Order'] }),
    orders: build.query({ query: () => '/orders', transformResponse: (r) => r.orders, providesTags: ['Order'] }),
    order: build.query({ query: (id) => `/orders/${id}`, transformResponse: (r) => r.order, providesTags: ['Order'] }),
    pay: build.mutation({ query: (id) => ({ url: `/orders/${id}/pay`, method: 'POST' }) }),
    demoPay: build.mutation({ query: (id) => ({ url: `/orders/${id}/demo-payment`, method: 'POST' }), invalidatesTags: ['Order'] }),
    cancelOrder: build.mutation({ query: (id) => ({ url: `/orders/${id}/cancel`, method: 'POST' }), invalidatesTags: ['Order'] }),
    rateOrder: build.mutation({
      query: ({ id, value }) => ({ url: `/orders/${id}/rating`, method: 'PUT', body: { value } }),
      invalidatesTags: ['Order', 'Restaurant'],
    }),
    board: build.query({ query: () => '/kitchen/orders', transformResponse: (r) => r.orders, providesTags: ['Board'] }),
    advance: build.mutation({
      query: ({ id, from }) => ({ url: `/kitchen/orders/${id}/advance`, method: 'POST', body: { from } }),
      invalidatesTags: ['Board'],
    }),
    setAvailable: build.mutation({
      query: ({ slug, dish, available }) => ({ url: `/kitchen/restaurants/${slug}/dishes/${dish}`, method: 'PUT', body: { available } }),
      invalidatesTags: ['Restaurant'],
    }),
  }),
});

export const {
  useConfigQuery, useMeQuery, useSignInMutation, useSignOutMutation, useRestaurantsQuery, useCuisinesQuery,
  useRestaurantQuery, useQuoteQuery, usePlaceOrderMutation, useOrdersQuery, useOrderQuery, usePayMutation,
  useDemoPayMutation, useCancelOrderMutation, useRateOrderMutation, useBoardQuery, useAdvanceMutation, useSetAvailableMutation,
} = api;

export const errorText = (error) =>
  error?.data?.error ?? 'We could not reach the server. Check your connection and try again.';
