import { type NextRequest, NextResponse } from "next/server";
import { getConfig } from "../../../../lib/config";
import { deleteSession } from "../../../../lib/session";

export async function POST(request: NextRequest) {
  const config = getConfig();
  if (!config) return new NextResponse("Configuration GitHub absente ou invalide.", { status: 503 });
  if (request.headers.get("origin") !== config.origin) return new NextResponse("Origine non autorisée.", { status: 403 });
  deleteSession(request.cookies.get("github_session")?.value);
  const response = NextResponse.redirect(config.origin, 303);
  response.cookies.set("github_session", "", { httpOnly: true, secure: config.secure, sameSite: "lax", path: "/", maxAge: 0 });
  response.headers.set("Cache-Control", "no-store");
  return response;
}
