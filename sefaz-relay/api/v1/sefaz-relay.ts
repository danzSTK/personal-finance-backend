import type { IncomingMessage, ServerResponse } from 'node:http';
import { RELAY_MAX_REQUEST_BYTES } from '../../src/core/relay.contract';
import { handleRelayRequest } from '../../src/core/relay.handler';

type VercelLikeRequest = IncomingMessage & {
  body?: unknown;
};

interface ReadBodyResult {
  rawBody: Buffer | string;
  bodyTooLarge: boolean;
}

function readPreParsedBody(body: unknown): ReadBodyResult {
  if (Buffer.isBuffer(body)) {
    return {
      rawBody: body.byteLength > RELAY_MAX_REQUEST_BYTES ? Buffer.alloc(0) : body,
      bodyTooLarge: body.byteLength > RELAY_MAX_REQUEST_BYTES,
    };
  }

  if (typeof body === 'string') {
    const byteLength = Buffer.byteLength(body, 'utf8');
    return {
      rawBody: byteLength > RELAY_MAX_REQUEST_BYTES ? Buffer.alloc(0) : body,
      bodyTooLarge: byteLength > RELAY_MAX_REQUEST_BYTES,
    };
  }

  const serialized = JSON.stringify(body);
  const byteLength = Buffer.byteLength(serialized, 'utf8');
  return {
    rawBody: byteLength > RELAY_MAX_REQUEST_BYTES ? Buffer.alloc(0) : serialized,
    bodyTooLarge: byteLength > RELAY_MAX_REQUEST_BYTES,
  };
}

async function readRequestBody(req: VercelLikeRequest): Promise<ReadBodyResult> {
  const contentLengthHeader = req.headers['content-length'];
  const rawLength = Array.isArray(contentLengthHeader) ? contentLengthHeader[0] : contentLengthHeader;
  if (rawLength) {
    const parsedLength = Number(rawLength);
    if (Number.isFinite(parsedLength) && parsedLength > RELAY_MAX_REQUEST_BYTES) {
      return { rawBody: Buffer.alloc(0), bodyTooLarge: true };
    }
  }

  if (req.readableEnded) {
    try {
      const preParsedBody = req.body;
      if (preParsedBody !== undefined) {
        return readPreParsedBody(preParsedBody);
      }
    } catch {
      return { rawBody: '', bodyTooLarge: false };
    }
  }

  const chunks: Buffer[] = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    const bufferChunk = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += bufferChunk.byteLength;

    if (totalBytes > RELAY_MAX_REQUEST_BYTES) {
      return { rawBody: Buffer.alloc(0), bodyTooLarge: true };
    }

    chunks.push(bufferChunk);
  }

  return {
    rawBody: Buffer.concat(chunks),
    bodyTooLarge: false,
  };
}

export default async function handler(req: VercelLikeRequest, res: ServerResponse): Promise<void> {
  const method = (req.method ?? '').toUpperCase();
  const bodyResult = method === 'POST' ? await readRequestBody(req) : { rawBody: '', bodyTooLarge: false };

  const result = await handleRelayRequest({
    method: req.method,
    headers: req.headers,
    rawBody: bodyResult.rawBody,
    bodyTooLarge: bodyResult.bodyTooLarge,
    env: process.env,
  });

  res.statusCode = result.statusCode;
  for (const [key, value] of Object.entries(result.headers)) {
    res.setHeader(key, value);
  }
  res.end(JSON.stringify(result.body));
}
