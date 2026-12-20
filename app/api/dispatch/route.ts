import { type NextRequest, NextResponse } from "next/server";
import { getConfig } from "../../../lib/config";
import { createGitHubService, GitHubError } from "../../../lib/github";
import { readRequestBody, InvalidRequestBodyError, RequestBodyTooLargeError } from "../../../lib/request-body";
import { getSession } from "../../../lib/session";

export async function POST(request: NextRequest) {
  const config = getConfig();
  if (!config) return new NextResponse("Configuration GitHub invalide.", { status: 503 });
  if (request.headers.get("origin") !== config.origin) return new NextResponse("Origine non autorisée.", { status: 403 });
  const session = getSession(request.cookies.get("github_session")?.value);
  if (!session) return new NextResponse("Session expirée. Reconnectez-vous.", { status: 401 });
  if (!request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded")) return new NextResponse("Format invalide.", { status: 415 });
  let body: string;
  try {
    body = await readRequestBody(request.body, 100_000);
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) return new NextResponse("Requête trop volumineuse.", { status: 413 });
    if (error instanceof InvalidRequestBodyError) return new NextResponse("Corps de requête invalide.", { status: 400 });
    throw error;
  }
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
  const target = new URL("/workflows", config.origin);
  target.searchParams.set("repository", repository);
  target.searchParams.set("workflow", workflow);
  target.searchParams.set("ref", ref);
  target.searchParams.set("dispatch", result);
  target.hash = "launch";
  const response = NextResponse.redirect(target, 303);
  response.headers.set("Cache-Control", "no-store");
  return response;
}
