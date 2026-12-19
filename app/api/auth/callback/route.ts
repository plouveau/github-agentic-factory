import { type NextRequest, NextResponse } from "next/server";
import { getConfig } from "../../../../lib/config";
import { verifyAttempt, createSession, deleteSession } from "../../../../lib/session";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const config = getConfig();
  if (!config) return new NextResponse("Configuration GitHub absente ou invalide.", { status: 503 });
  const fail = () => {
    const response = NextResponse.redirect(`${config.origin}/?auth_error=1`);
    response.cookies.set("github_oauth_state", "", { httpOnly: true, secure: config.secure, sameSite: "lax", path: "/", maxAge: 0 });
    response.headers.set("Cache-Control", "no-store");
    response.headers.set("Referrer-Policy", "no-referrer");
    return response;
  };
  const verifier = verifyAttempt(request.nextUrl.searchParams.get("state"), request.cookies.get("github_oauth_state")?.value);
  const code = request.nextUrl.searchParams.get("code");
  if (!verifier || !code || request.nextUrl.searchParams.has("error")) return fail();
  let tokenResponse: Response;
  try {
    tokenResponse = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ client_id: config.clientId, client_secret: config.clientSecret, code, code_verifier: verifier, redirect_uri: `${config.origin}/api/auth/callback` }),
      cache: "no-store",
      redirect: "error",
    });
  } catch {
    return fail();
  }
  if (!tokenResponse.ok) return fail();
  let data: { access_token?: unknown; expires_in?: unknown };
  try {
    data = await tokenResponse.json();
  } catch {
    return fail();
  }
  if (typeof data.access_token !== "string" || !data.access_token ||
      (data.expires_in !== undefined && typeof data.expires_in !== "number")) return fail();
  let session: ReturnType<typeof createSession>;
  try {
    session = createSession(data.access_token, data.expires_in as number | undefined);
  } catch {
    return fail();
  }
  deleteSession(request.cookies.get("github_session")?.value);
  const response = NextResponse.redirect(config.origin);
  response.cookies.set("github_session", session.id, { httpOnly: true, secure: config.secure, sameSite: "lax", path: "/", maxAge: session.maxAge });
  response.cookies.set("github_oauth_state", "", { httpOnly: true, secure: config.secure, sameSite: "lax", path: "/", maxAge: 0 });
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
