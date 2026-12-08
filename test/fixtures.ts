import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Load a fixture: one report per non-comment line, hex encoded. */
export function fixture(device: string, name: string): Uint8Array[] {
  return readFileSync(join(import.meta.dirname, 'fixtures', device, name), 'utf8')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'))
    .map((l) => new Uint8Array(Buffer.from(l.replace(/^(OUT|IN|FEAT_SET|FEAT_GET)\s+/, '').replace(/\s/g, ''), 'hex')));
}

export const hex = (b: Uint8Array) => Buffer.from(b).toString('hex');
export const hexAll = (bs: readonly Uint8Array[]) => bs.map(hex);
