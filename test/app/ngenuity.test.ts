import { describe, expect, it } from 'vitest';
import { NgenuityDetector, parseTasklist } from '../../src/app/main/ngenuity.js';

const BASE = [
  '"System Idle Process","0","Services","0","8 K"',
  '"explorer.exe","5120","Console","1","182.340 K"',
  '"Code.exe","7788","Console","1","250.112 K"',
].join('\r\n');

describe('NGENUITY detection', () => {
  it('finds NGenuity2.exe', () => {
    expect(parseTasklist(`${BASE}\r\n"NGenuity2.exe","9100","Console","1","210.004 K"\r\n`)).toEqual(['NGenuity2.exe']);
  });
  it('finds the helper alone (it keeps running after the window is closed)', () => {
    expect(parseTasklist(`${BASE}\r\n"NGenuity2Helper.exe","9200","Console","1","40.000 K"`)).toEqual(['NGenuity2Helper.exe']);
  });
  it('nothing running', () => {
    expect(parseTasklist(BASE)).toEqual([]);
    expect(parseTasklist('')).toEqual([]);
    expect(parseTasklist('INFO: No tasks are running which match the specified criteria.')).toEqual([]);
  });
  it('reports only changes', async () => {
    let out = BASE;
    const changes: boolean[] = [];
    const d = new NgenuityDetector((r) => changes.push(r), async () => out);
    await d.check();
    await d.check();
    out = `${BASE}\r\n"NGenuity2.exe","1","Console","1","1 K"`;
    await d.check();
    await d.check();
    out = BASE;
    await d.check();
    expect(changes).toEqual([false, true, false]);
  });
});
