import type { HyperxApi } from '../shared/ipc.js';

declare global {
  interface Window {
    hyperx: HyperxApi;
  }
}
