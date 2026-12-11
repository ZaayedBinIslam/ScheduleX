import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { deleteProject, getProject, updateProject } from "@/lib/fet/projectService";
import { syncProjectTimetableEdit } from "@/lib/fet/timetableService";
import { ProjectSchema } from "@/lib/fet/schema";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(["scheduler"]);
  if (auth.error) return auth.error;
  const { id } = await params;
  const project = await getProject(id, auth.user.id);
  if (!project) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ project });
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(["scheduler"]);
  if (auth.error) return auth.error;
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  if (!body?.project) {
    return NextResponse.json({ error: "Missing project body" }, { status: 400 });
  }

  const parsed = ProjectSchema.safeParse(body.project);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid project body", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const project = parsed.data;
  project.id = id;
  const updated = await updateProject(id, project, auth.user.id);
  if (!updated)
    return NextResponse.json({ error: "Not found" }, { status: 404 });

  if (updated.timetable) {
    await syncProjectTimetableEdit({
      projectId: updated.id,
      userId: auth.user.id,
      projectName: updated.name,
      timetable: updated.timetable,
    });
  }

  return NextResponse.json({ project: updated });
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(["scheduler"]);
  if (auth.error) return auth.error;
  const { id } = await params;
  const ok = await deleteProject(id, auth.user.id);
  if (!ok) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
