import { EventEmitter } from 'node:events';

/** Order changes are announced here and forwarded to browsers by live.js. */
export const bus = new EventEmitter();
