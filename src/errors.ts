/** Error categories with distinct CLI exit codes (see specs/cli). */
export type ErrorCode =
  | 'VALIDATION'
  | 'NOT_FOUND'
  | 'IN_USE'
  | 'TIMEOUT'
  | 'BAD_RESPONSE'
  | 'UNSUPPORTED'
  | 'UNAVAILABLE'
  | 'FORBIDDEN';

export const EXIT_CODES: Record<ErrorCode, number> = {
  VALIDATION: 2,
  NOT_FOUND: 3,
  IN_USE: 4,
  TIMEOUT: 5,
  BAD_RESPONSE: 5,
  UNSUPPORTED: 6,
  UNAVAILABLE: 7,
  FORBIDDEN: 8,
};

export class HxError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly hint?: string,
  ) {
    super(message);
    this.name = 'HxError';
  }
}

export const validation = (msg: string, hint?: string) => new HxError('VALIDATION', msg, hint);
export const unsupported = (msg: string, hint?: string) => new HxError('UNSUPPORTED', msg, hint);

/**
 * Hardware (2026-12-08): with NGENUITY running the device still opens, but its helper talks to the
 * device at the same time and commands time out, so the "in use" hint has to come with the timeout.
 */
export const TIMEOUT_HINT = 'se o HyperX NGENUITY (ou o NGenuity2Helper.exe) estiver aberto, feche-o e tente de novo';

/** The error's own hint, completed with the NGENUITY hint on timeouts. */
export function errorHint(e: HxError): string | undefined {
  return e.hint ?? (e.code === 'TIMEOUT' ? TIMEOUT_HINT : undefined);
}

/** Serialisable form used by `--json` and by the desktop app's IPC. */
export interface ErrorPayload {
  code: ErrorCode | 'INTERNAL';
  message: string;
  hint?: string;
}

export function errorPayload(e: unknown): ErrorPayload {
  if (e instanceof HxError) {
    const hint = errorHint(e);
    return { code: e.code, message: e.message, ...(hint ? { hint } : {}) };
  }
  return { code: 'INTERNAL', message: e instanceof Error ? e.message : String(e) };
}
