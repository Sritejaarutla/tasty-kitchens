import { useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';
import { io } from 'socket.io-client';
import { api } from '../store/api.js';

/** Keeps one order current over a WebSocket. After a dropped connection it catches up by itself. */
export function useLiveOrder(id, active) {
  const dispatch = useDispatch();
  const [online, setOnline] = useState(true);
  useEffect(() => {
    if (!active) return undefined;
    const put = (order) => order?.id === id && dispatch(api.util.upsertQueryData('order', id, order));
    const socket = io();
    socket.on('connect', () => {
      setOnline(true);
      socket.emit('follow', id, put);
    });
    socket.on('disconnect', () => setOnline(false));
    socket.on('connect_error', () => setOnline(false));
    socket.on('order', put);
    return () => socket.close();
  }, [id, active, dispatch]);
  return online;
}

/** Refreshes the kitchen board whenever an order appears or changes step. */
export function useLiveBoard() {
  const dispatch = useDispatch();
  useEffect(() => {
    const seen = new Map();
    const refresh = () => dispatch(api.util.invalidateTags(['Board']));
    const socket = io();
    socket.on('connect', refresh);
    socket.on('order', ({ id, status }) => {
      if (seen.get(id) !== status) refresh();
      seen.set(id, status);
    });
    return () => socket.close();
  }, [dispatch]);
}
