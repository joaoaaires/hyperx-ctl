import { describe, expect, it } from 'vitest';
import { DeviceQueue } from '../../src/app/main/queue.js';

const deferred = () => {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => (resolve = r));
  return { promise, resolve };
};

describe('DeviceQueue', () => {
  it('serialises jobs of the same device in arrival order', async () => {
    const q = new DeviceQueue();
    const log: string[] = [];
    const gate = deferred();
    const a = q.run('m', async () => {
      log.push('a:start');
      await gate.promise;
      log.push('a:end');
      return 'a';
    });
    const b = q.run('m', async () => {
      log.push('b');
      return 'b';
    });
    await Promise.resolve();
    expect(log).toEqual(['a:start']);
    expect(q.busy('m')).toBe(true);
    gate.resolve();
    expect(await Promise.all([a, b])).toEqual(['a', 'b']);
    expect(log).toEqual(['a:start', 'a:end', 'b']);
    expect(q.busy('m')).toBe(false);
  });

  it('different devices run independently', async () => {
    const q = new DeviceQueue();
    const gate = deferred();
    const slow = q.run('kb', () => gate.promise.then(() => 'kb'));
    expect(await q.run('m', async () => 'm')).toBe('m');
    gate.resolve();
    expect(await slow).toBe('kb');
  });

  it('a failing job does not block the next one', async () => {
    const q = new DeviceQueue();
    const a = q.run('m', async () => {
      throw new Error('x');
    });
    const b = q.run('m', async () => 'ok');
    await expect(a).rejects.toThrow('x');
    expect(await b).toBe('ok');
  });

  it('discard rejects pending jobs with NOT_FOUND and lets the running one finish', async () => {
    const q = new DeviceQueue();
    const gate = deferred();
    let ranB = false;
    const a = q.run('m', () => gate.promise.then(() => 'a'));
    const b = q.run('m', async () => {
      ranB = true;
    });
    q.discard('m');
    await expect(b).rejects.toMatchObject({ code: 'NOT_FOUND' });
    gate.resolve();
    expect(await a).toBe('a');
    expect(ranB).toBe(false);
  });
});
