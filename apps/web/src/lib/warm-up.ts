import "server-only";

const PATHS = ["/pt", "/pt/login", "/pt/dashboard", "/api/playlists"];
const ROUNDS = 10;

/** Requests public pages from this server at startup, so the first visitor does not wait for code to load and compile. */
export async function warmServer(): Promise<void> {
  const origin = `http://127.0.0.1:${process.env.PORT ?? 3000}`;

  try {
    for (let round = 0; round < ROUNDS; round++) {
      for (const path of PATHS) {
        const response = await fetch(origin + path, { redirect: "manual", signal: AbortSignal.timeout(5000) });
        await response.arrayBuffer();
      }
    }
  } catch {
    // Only an optimization: the server may not listen on this address.
  }
}
