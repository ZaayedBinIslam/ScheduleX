import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { createProject, listProjects } from "@/lib/fet/projectService";
import { newProject, type Project } from "@/lib/fet/types";

export async function GET() {
  const auth = await requireRole(["scheduler"]);
  if (auth.error) return auth.error;
  try {
    const projects = await listProjects(auth.user.id);
    return NextResponse.json({ projects });
  } catch (e) {
    return NextResponse.json(
      { error: (e as Error).message },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(["scheduler"]);
  if (auth.error) return auth.error;
  try {
    const body = await req.json().catch(() => ({}));
    const name =
      typeof body?.name === "string" && body.name.trim()
        ? body.name.trim()
        : "Untitled Project";
    const project: Project = newProject(name);
    const saved = await createProject(project, auth.user.id);
    return NextResponse.json({ project: saved }, { status: 201 });
  } catch (e) {
    return NextResponse.json(
      { error: (e as Error).message },
      { status: 500 }
    );
  }
}
