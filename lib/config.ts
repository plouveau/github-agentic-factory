export type GitHubConfig = { clientId: string; clientSecret: string; origin: string; secure: boolean };

export function getConfig(): GitHubConfig | null {
  const { GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, APP_URL } = process.env;
  if (!GITHUB_CLIENT_ID || !GITHUB_CLIENT_SECRET || !APP_URL) return null;
  try {
    const url = new URL(APP_URL);
    const localHttp = url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) && process.env.NODE_ENV !== "production";
    if ((url.protocol !== "https:" && !localHttp) || url.username || url.password || url.pathname !== "/" || url.search || url.hash) return null;
    return { clientId: GITHUB_CLIENT_ID, clientSecret: GITHUB_CLIENT_SECRET, origin: url.origin, secure: url.protocol === "https:" };
  } catch {
    return null;
  }
}
