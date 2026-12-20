import { type NextRequest, NextResponse } from "next/server";
import { getConfig } from "../../../../lib/config";
import { createGitHubService, GitHubError } from "../../../../lib/github";
import { getSession } from "../../../../lib/session";

export const dynamic = "force-dynamic";

function sanitizeFilename(name: string): string {
  const cleaned = name.replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 100);
  return cleaned || "artifact";
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ artifactId: string }> },
) {
  const config = getConfig();
  if (!config) return new NextResponse("Configuration GitHub invalide.", { status: 503 });
  const session = getSession(request.cookies.get("github_session")?.value);
  if (!session) return new NextResponse("Session expirée. Reconnectez-vous.", { status: 401 });

  const { artifactId } = await context.params;
  const repository = request.nextUrl.searchParams.get("repository");
  if (!repository || !/^\d+$/.test(repository) || !/^\d+$/.test(artifactId)) {
    return new NextResponse("Paramètres d’artefact invalides.", { status: 400 });
  }

  try {
    const download = await createGitHubService(session.token).downloadArtifact(Number(repository), Number(artifactId));
    const headers = new Headers({
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${sanitizeFilename(download.name)}.zip"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    });
    if (download.contentLength && /^\d+$/.test(download.contentLength)) {
      headers.set("Content-Length", download.contentLength);
    }
    return new NextResponse(download.body, { status: 200, headers });
  } catch (error) {
    if (error instanceof GitHubError) {
      const status = error.kind === "authentication" ? 401 : error.kind === "authorization" ? 403 : 502;
      return new NextResponse(error.message, { status, headers: { "Cache-Control": "no-store" } });
    }
    return new NextResponse("Impossible de télécharger cet artefact.", { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
