import { NextResponse } from "next/server";
import { getConfig } from "../../../../lib/config";
import { createAttempt } from "../../../../lib/session";

export const dynamic = "force-dynamic";

export async function GET() {
  const config = getConfig();
  if (!config) return new NextResponse("Configuration GitHub absente ou invalide.", { status: 503 });
  const { state, challenge, cookie } = createAttempt();
  const url = new URL("https://github.com/login/oauth/authorize");
  url.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: `${config.origin}/api/auth/callback`,
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  }).toString();
  const response = NextResponse.redirect(url);
  response.cookies.set("github_oauth_state", cookie, { httpOnly: true, secure: config.secure, sameSite: "lax", path: "/", maxAge: 600 });
  response.headers.set("Cache-Control", "no-store");
  return response;
}
