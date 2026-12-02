import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleHealthRequest } from '../../src/core/relay.handler';

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const result = handleHealthRequest(process.env, req.method ?? 'GET');

  res.statusCode = result.statusCode;
  for (const [key, value] of Object.entries(result.headers)) {
    res.setHeader(key, value);
  }

  if ((req.method ?? '').toUpperCase() === 'HEAD') {
    res.end();
    return;
  }

  res.end(JSON.stringify(result.body));
}
