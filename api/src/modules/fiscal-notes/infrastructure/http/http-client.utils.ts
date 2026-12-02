import { FiscalNoteResponseTooLargeError } from '@/modules/fiscal-notes/application/errors';

const ALLOWED_HTTP_PROTOCOLS = new Set(['http:', 'https:']);
const HEADER_CONTENT_LENGTH = 'content-length';

export function validateHttpBaseUrl(rawBaseUrl: string, label: string): string {
  const parsed = new URL(rawBaseUrl);
  if (!ALLOWED_HTTP_PROTOCOLS.has(parsed.protocol)) {
    throw new Error(`Invalid ${label} base URL protocol: ${parsed.protocol}`);
  }

  return parsed.toString().replace(/\/+$/, '');
}

export function assertContentLengthWithinLimit(
  response: Response,
  controller: AbortController,
  maxBytes: number,
): void {
  const contentLengthRaw = response.headers.get(HEADER_CONTENT_LENGTH);
  if (!contentLengthRaw) {
    return;
  }

  const contentLength = Number(contentLengthRaw);
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    controller.abort();
    throw new FiscalNoteResponseTooLargeError();
  }
}

export async function readResponseTextWithLimit(
  response: Response,
  controller: AbortController,
  maxBytes: number,
): Promise<string> {
  if (!response.body || typeof response.body.getReader !== 'function') {
    const text = await response.text();
    if (Buffer.byteLength(text, 'utf8') > maxBytes) {
      controller.abort();
      throw new FiscalNoteResponseTooLargeError();
    }

    return text;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let totalBytes = 0;
  const chunks: string[] = [];

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }

      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          await reader.cancel().catch(() => undefined);
          controller.abort();
          throw new FiscalNoteResponseTooLargeError();
        }

        chunks.push(decoder.decode(value, { stream: true }));
      }
    }

    chunks.push(decoder.decode());
    return chunks.join('');
  } finally {
    reader.releaseLock();
  }
}

export async function cancelBodyQuietly(response: Response): Promise<void> {
  if (response.body && typeof response.body.cancel === 'function') {
    await response.body.cancel().catch(() => undefined);
  }
}

export function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}

export function isNetworkError(error: unknown): boolean {
  return error instanceof TypeError;
}

export function delayMs(ms: number): Promise<void> {
  return new Promise(resolve => {
    setTimeout(resolve, ms);
  });
}
