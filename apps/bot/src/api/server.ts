import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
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

function handleHealth(client: Client, response: ServerResponse): void {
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

function handleRequest(client: Client, request: IncomingMessage, response: ServerResponse): void {
  if (request.method === 'GET' && request.url === '/health') {
    handleHealth(client, response);
    return;
  }

  sendJson(response, 404, { ok: false, error: 'Not found' });
}

export function startApiServer(client: Client): void {
  const host = process.env.API_HOST || 'localhost';
  const port = Number.parseInt(process.env.API_PORT || '5000', 10);

  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(`Invalid API_PORT: ${process.env.API_PORT}`);
  }

  const server = createServer((request, response) => {
    handleRequest(client, request, response);
  });

  server.listen(port, host, () => {
    console.log(`HTTP API listening on http://${host}:${port}`);
  });
}
