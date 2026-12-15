import { addAbortListener } from 'node:events';
import type { z } from 'zod';

const BASE_URL = 'https://musicbrainz.org/ws/2/';
const REQUEST_INTERVAL_MS = 1_000;
const MAX_TIMER_MS = 2_147_483_647;
const RETRYABLE_STATUSES = new Set([408, 429, 500, 502, 503, 504]);

// Shared across all MusicBrainz client instances in this process.
let nextRequestAt = 0;

export type MusicBrainzErrorCode =
  | 'invalid_input'
  | 'aborted'
  | 'timeout'
  | 'network'
  | 'rate_limited'
  | 'unavailable'
  | 'not_found'
  | 'http'
  | 'invalid_response';

export class MusicBrainzError extends Error {
  constructor(
    readonly code: MusicBrainzErrorCode,
    readonly status?: number,
  ) {
    super(
      status === undefined
        ? `MusicBrainz: ${code}`
        : `MusicBrainz: ${code} (${status})`,
    );
    this.name = 'MusicBrainzError';
  }
}

export interface MusicBrainzClientOptions {
  userAgent: string;
  timeoutMs?: number;
  maxRetries?: number;
  fetch?: typeof globalThis.fetch;
}

function isIdentifyingUserAgent(value: string) {
  if (/[^ -~]/.test(value)) return false;
  const contact = /^[!-~]+\/[!-~]+ \( *([^() ]+) *\)$/.exec(value)?.[1];
  if (!contact) return false;
  const url = URL.parse(contact);
  return (
    /^\S+@[^@\s]+\.[^@\s]+$/.test(contact) ||
    url?.protocol === 'https:' ||
    url?.protocol === 'http:'
  );
}

function retryAfterMs(value: string | null) {
  if (!value) return 0;
  if (/^\d+$/.test(value)) {
    return Math.min(Number(value) * 1_000, Number.MAX_SAFE_INTEGER);
  }
  const date = Date.parse(value);
  return Number.isNaN(date) ? 0 : Math.max(0, date - Date.now());
}

function waitForDelay(delay: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      abortListener?.[Symbol.dispose]();
      resolve();
    }, delay);
    const abortListener =
      signal &&
      addAbortListener(signal, () => {
        clearTimeout(timer);
        reject(new MusicBrainzError('aborted'));
      });
  });
}

async function waitForRequestSlot(earliestStart: number, signal?: AbortSignal) {
  while (true) {
    if (signal?.aborted) throw new MusicBrainzError('aborted');
    const now = performance.now();
    const wait = Math.max(nextRequestAt, earliestStart) - now;
    if (wait <= 0) {
      nextRequestAt = now + REQUEST_INTERVAL_MS;
      return;
    }
    await waitForDelay(Math.min(Math.ceil(wait), MAX_TIMER_MS), signal);
  }
}

function httpError(status: number) {
  if (status === 429) return new MusicBrainzError('rate_limited', status);
  if (status === 404) return new MusicBrainzError('not_found', status);
  if (RETRYABLE_STATUSES.has(status))
    return new MusicBrainzError('unavailable', status);
  return new MusicBrainzError('http', status);
}

export class MusicBrainzHttp {
  private readonly userAgent: string;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly fetch: typeof globalThis.fetch;

  constructor(options: MusicBrainzClientOptions) {
    this.userAgent = options.userAgent;
    this.timeoutMs = options.timeoutMs ?? 10_000;
    this.maxRetries = options.maxRetries ?? 2;
    this.fetch = options.fetch ?? globalThis.fetch;
    if (
      !isIdentifyingUserAgent(this.userAgent) ||
      !Number.isInteger(this.timeoutMs) ||
      this.timeoutMs < 1 ||
      this.timeoutMs > MAX_TIMER_MS ||
      !Number.isInteger(this.maxRetries) ||
      this.maxRetries < 0 ||
      this.maxRetries > 5
    ) {
      throw new MusicBrainzError('invalid_input');
    }
  }

  async get<T>(
    path: string,
    params: Record<string, string>,
    schema: z.ZodType<T>,
    signal?: AbortSignal,
  ): Promise<T> {
    const url = new URL(path, BASE_URL);
    url.search = new URLSearchParams({ ...params, fmt: 'json' }).toString();

    let earliestStart = 0;
    for (let attempt = 0; ; attempt++) {
      await waitForRequestSlot(earliestStart, signal);
      try {
        return await this.getOnce(url, schema, signal);
      } catch (error) {
        if (
          !(error instanceof MusicBrainzError) ||
          !['rate_limited', 'unavailable', 'timeout', 'network'].includes(
            error.code,
          ) ||
          attempt >= this.maxRetries
        ) {
          throw error;
        }
        earliestStart = performance.now() + REQUEST_INTERVAL_MS * 2 ** attempt;
      }
    }
  }

  private async getOnce<T>(
    url: URL,
    schema: z.ZodType<T>,
    signal?: AbortSignal,
  ): Promise<T> {
    if (signal?.aborted) throw new MusicBrainzError('aborted');
    const timeout = new AbortController();
    const timer = setTimeout(() => timeout.abort(), this.timeoutMs);
    const requestSignal = signal
      ? AbortSignal.any([signal, timeout.signal])
      : timeout.signal;
    let payload: unknown;

    try {
      const response = await this.fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': this.userAgent },
        redirect: 'manual',
        signal: requestSignal,
      });
      requestSignal.throwIfAborted();
      if (!response.ok) {
        if (RETRYABLE_STATUSES.has(response.status)) {
          const delay = retryAfterMs(response.headers.get('Retry-After'));
          nextRequestAt = Math.max(nextRequestAt, performance.now() + delay);
        }
        void response.body?.cancel().catch(() => undefined);
        throw httpError(response.status);
      }
      payload = await response.json();
      requestSignal.throwIfAborted();
    } catch (error) {
      if (signal?.aborted) throw new MusicBrainzError('aborted');
      if (timeout.signal.aborted) throw new MusicBrainzError('timeout');
      if (error instanceof MusicBrainzError) throw error;
      if (error instanceof SyntaxError)
        throw new MusicBrainzError('invalid_response');
      throw new MusicBrainzError('network');
    } finally {
      clearTimeout(timer);
    }

    const parsed = schema.safeParse(payload);
    if (!parsed.success) throw new MusicBrainzError('invalid_response');
    return parsed.data;
  }
}
