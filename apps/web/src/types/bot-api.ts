export type BotHealthResponse = {
  ok: boolean;
  bot: {
    ready: boolean;
    user: string | null;
  };
  error?: string;
};
