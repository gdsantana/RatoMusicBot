import { timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

type UnauthorizedResponse = {
  ok: false;
  error: {
    code: 'UNAUTHORIZED';
    message: string;
  };
};

function getExpectedBotApiToken(): string {
  const token = process.env.BOT_API_TOKEN;

  if (!token) {
    throw new Error('BOT_API_TOKEN is required to protect the bot API.');
  }

  return token;
}

function isValidBearerToken(authorizationHeader: string | undefined, expectedToken: string): boolean {
  const prefix = 'Bearer ';

  if (!authorizationHeader?.startsWith(prefix)) {
    return false;
  }

  const receivedToken = authorizationHeader.slice(prefix.length).trim();
  const received = Buffer.from(receivedToken);
  const expected = Buffer.from(expectedToken);

  return received.length === expected.length && timingSafeEqual(received, expected);
}

async function requireBotApiToken(request: FastifyRequest, reply: FastifyReply, expectedToken: string): Promise<void> {
  const authorizationHeader = request.headers.authorization;

  if (isValidBearerToken(authorizationHeader, expectedToken)) {
    return;
  }

  const hasAuthorizationHeader = typeof authorizationHeader === 'string' && authorizationHeader.length > 0;

  const body: UnauthorizedResponse = {
    ok: false,
    error: {
      code: 'UNAUTHORIZED',
      message: hasAuthorizationHeader ? 'Invalid bot API token.' : 'Missing bot API token.'
    }
  };

  await reply.code(401).send(body);
}

export async function registerBotApiAuth(app: FastifyInstance): Promise<void> {
  const expectedToken = getExpectedBotApiToken();

  app.addHook('onRequest', async (request, reply) => {
    await requireBotApiToken(request, reply, expectedToken);
  });
}
