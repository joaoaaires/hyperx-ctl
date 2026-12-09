import { execFile } from 'node:child_process';

export const NGENUITY_CHECK_MS = 10_000;

const NGENUITY_IMAGE = /^ngenuity2.*\.exe$/i;

/** Names of NGENUITY processes in `tasklist /FO CSV /NH` output (NGenuity2.exe, NGenuity2Helper.exe…). */
export function parseTasklist(csv: string): string[] {
  const found = new Set<string>();
  for (const line of csv.split(/\r?\n/)) {
    const m = /^"([^"]*)"/.exec(line.trim());
    if (m && NGENUITY_IMAGE.test(m[1]!)) found.add(m[1]!);
  }
  return [...found];
}

/** Runs `tasklist` (Windows only; elsewhere there is no NGENUITY). */
export function runTasklist(): Promise<string> {
  if (process.platform !== 'win32') return Promise.resolve('');
  return new Promise((resolve) => {
    execFile('tasklist', ['/FO', 'CSV', '/NH'], { windowsHide: true, timeout: 5_000 }, (err, stdout) => resolve(err ? '' : stdout));
  });
}

/** Polls the process list and reports changes (running ↔ not running). */
export class NgenuityDetector {
  private timer: ReturnType<typeof setInterval> | undefined;
  private state: boolean | undefined;

  constructor(
    private readonly onChange: (running: boolean, processes: string[]) => void,
    private readonly list: () => Promise<string> = runTasklist,
  ) {}

  get running(): boolean {
    return this.state ?? false;
  }

  async check(): Promise<boolean> {
    const procs = parseTasklist(await this.list());
    const running = procs.length > 0;
    if (running !== this.state) {
      this.state = running;
      this.onChange(running, procs);
    }
    return running;
  }

  start(intervalMs = NGENUITY_CHECK_MS): void {
    if (this.timer) return;
    void this.check();
    this.timer = setInterval(() => void this.check(), intervalMs);
  }

  stop(): void {
    clearInterval(this.timer);
    this.timer = undefined;
  }
}
