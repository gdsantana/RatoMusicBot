export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startRetention } = await import("./lib/operational-log-directory");
    startRetention();

    const { startDirectory } = await import("./lib/auth/directory");
    const { warmPlaylists } = await import("./lib/playlists/queries");
    // Not awaited: requests that arrive earlier read from Supabase.
    void startDirectory();
    void warmPlaylists();
  }
}
