export { Buffer } from 'buffer/';
export const process = { env: {}, nextTick: (work, ...args) => queueMicrotask(() => work(...args)) };
