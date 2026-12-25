export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startRetention } = await import("./lib/operational-log-directory");
    startRetention();

    const { startDirectory } = await import("./lib/auth/directory");
    const { warmPlaylists } = await import("./lib/playlists/queries");
    // Not awaited: requests that arrive earlier read from Supabase.
    void startDirectory();
    void warmPlaylists();

    if (process.env.NODE_ENV === "production") {
      const { warmServer } = await import("./lib/warm-up");
      // The server only starts to listen after this function returns.
      setTimeout(() => void warmServer(), 200).unref();
    }
  }
}
