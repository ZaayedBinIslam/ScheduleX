import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { getProject } from "@/lib/fet/projectService";
import { generateFetFile } from "@/lib/fet/generator";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(["scheduler"]);
  if (auth.error) return auth.error;
  const { id } = await params;
  const project = await getProject(id, auth.user.id);
  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const xml = generateFetFile(project);
  const safeName =
    (project.institution.name || project.name || "timetable")
      .replace(/[^a-z0-9_-]+/gi, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 60) || "timetable";

  return new NextResponse(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Content-Disposition": `attachment; filename="${safeName}.fet"`,
      "Cache-Control": "no-store",
    },
  });
}
