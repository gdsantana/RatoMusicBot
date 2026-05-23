import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Client } from 'discord.js';

type HealthResponse = {
  ok: boolean;
  bot: {
    ready: boolean;
    user: string | null;
  };
};

function sendJson(response: ServerResponse, statusCode: number, body: unknown): void {
  response.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8'
  });
  response.end(JSON.stringify(body));
}

export function isHealthRoute(request: IncomingMessage): boolean {
  return request.method === 'GET' && request.url === '/health';
}

export function handleHealthRoute(client: Client, response: ServerResponse): void {
  const ready = client.isReady();
  const body: HealthResponse = {
    ok: ready,
    bot: {
      ready,
      user: client.user?.tag ?? null
    }
  };

  sendJson(response, ready ? 200 : 503, body);
}
