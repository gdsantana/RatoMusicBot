import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { Client } from 'discord.js';

import { handleHealthRoute, isHealthRoute } from './routes/health';

type ApiRoute = {
  matches: (request: IncomingMessage) => boolean;
  handle: (client: Client, request: IncomingMessage, response: ServerResponse) => void;
};

const routes: ApiRoute[] = [
  {
    matches: isHealthRoute,
    handle: (client, _request, response) => handleHealthRoute(client, response)
  }
];

function sendJson(response: ServerResponse, statusCode: number, body: unknown): void {
  response.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8'
  });
  response.end(JSON.stringify(body));
}

function handleRequest(client: Client, request: IncomingMessage, response: ServerResponse): void {
  const route = routes.find((apiRoute) => apiRoute.matches(request));

  if (route) {
    route.handle(client, request, response);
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
