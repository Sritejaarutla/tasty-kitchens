/** Prices are whole paise everywhere, and only become rupees here. */
export const money = (paise) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: paise % 100 ? 2 : 0 }).format(paise / 100);

export const STATUS = {
  awaiting_payment: 'Waiting for payment',
  placed: 'Order placed',
  accepted: 'Accepted by the kitchen',
  preparing: 'Being cooked',
  on_the_way: 'On the way',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};
export const STEPS = ['placed', 'accepted', 'preparing', 'on_the_way', 'delivered'];

export const when = (date) =>
  new Date(date).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
export const time = (date) => new Date(date).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
