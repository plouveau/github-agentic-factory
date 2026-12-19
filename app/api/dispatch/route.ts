import { NextRequest, NextResponse } from "next/server";
import { getConfig } from "../../../lib/config";
import { createGitHubService, GitHubError } from "../../../lib/github";
import { getSession } from "../../../lib/session";

export async function POST(request: NextRequest) {
  const config = getConfig();
  if (!config) return new NextResponse("Configuration GitHub invalide.", { status: 503 });
  if (request.headers.get("origin") !== config.origin) return new NextResponse("Origine non autorisée.", { status: 403 });
  const session = getSession(request.cookies.get("github_session")?.value);
  if (!session) return new NextResponse("Session expirée. Reconnectez-vous.", { status: 401 });
  if (!request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded")) return new NextResponse("Format invalide.", { status: 415 });
  const body = await request.text();
  if (body.length > 100_000) return new NextResponse("Requête trop volumineuse.", { status: 413 });
  const form = new URLSearchParams(body);
  const repository = form.get("repository");
  const workflow = form.get("workflow");
  const ref = form.get("ref");
  if (!repository || !/^\d+$/.test(repository) || !workflow || !/^\d+$/.test(workflow) || !ref ||
      ["repository", "workflow", "ref"].some((key) => form.getAll(key).length !== 1)) return new NextResponse("Requête invalide.", { status: 400 });
  const inputs: Record<string, string> = Object.create(null);
  for (const [key, value] of form) {
    if (["repository", "workflow", "ref"].includes(key)) continue;
    if (!key.startsWith("input:") || Object.hasOwn(inputs, key.slice(6))) return new NextResponse("Paramètres invalides.", { status: 400 });
    inputs[key.slice(6)] = value;
  }
  let result = "accepted";
  try {
    await createGitHubService(session.token).dispatch(Number(repository), Number(workflow), ref, inputs);
  } catch (error) {
    result = error instanceof GitHubError ? error.kind : "invalid";
  }
  const target = new URL("/", config.origin);
  target.searchParams.set("repository", repository);
  target.searchParams.set("dispatch", result);
  target.hash = "launch";
  const response = NextResponse.redirect(target, 303);
  response.headers.set("Cache-Control", "no-store");
  return response;
}
