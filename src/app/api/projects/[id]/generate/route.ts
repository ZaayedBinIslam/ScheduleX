import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { getProject, setTimetable } from "@/lib/fet/projectService";
import { recordGeneratedTimetable } from "@/lib/fet/timetableService";
import { GenerationCancelledError, runGeneration } from "@/lib/fet/runner";
import { cancelRun, clearRun, registerRun } from "@/lib/fet/runRegistry";
import { validateProject } from "@/lib/fet/validate";

const STATUS_AFTER_STOP = "ready" as const;

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(["scheduler"]);
  if (auth.error) return auth.error;
  const userId = auth.user.id;

  const { id } = await params;
  const project = await getProject(id, userId);
  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const body = await req.json().catch(() => ({}));
  const forceFallback = Boolean(body?.forceFallback);
  const binaryPath =
    typeof body?.binaryPath === "string" ? body.binaryPath : undefined;
  const timeoutSeconds =
    typeof body?.timeoutSeconds === "number" && body.timeoutSeconds > 0
      ? body.timeoutSeconds
      : undefined;

  const issues = validateProject(project);
  const errors = issues.filter((i) => i.level === "error");
  if (errors.length) {
    return NextResponse.json(
      {
        error: "Project has validation errors",
        issues,
      },
      { status: 400 }
    );
  }

  await setTimetable(id, null, "generating", userId);

  const controller = registerRun(id);
  const abortOnDisconnect = () => controller.abort();
  req.signal.addEventListener("abort", abortOnDisconnect, { once: true });

  try {
    const result = await runGeneration(project, {
      forceFallback,
      binaryPath,
      timeoutSeconds,
      signal: controller.signal,
    });
    const updated = await setTimetable(id, result.timetable, "generated", userId);
    const record = await recordGeneratedTimetable({
      projectId: id,
      userId,
      projectName: project.name,
      timetable: result.timetable,
    });
    return NextResponse.json({
      project: updated,
      generatedTimetableId: record.id,
      engine: result.usedEngine,
      fetVersion: result.fetVersion,
      warnings: result.warnings,
      log: result.log,
      issues,
    });
  } catch (e) {
    if (e instanceof GenerationCancelledError) {
      await setTimetable(id, null, STATUS_AFTER_STOP, userId);
      return NextResponse.json(
        { error: e.message, cancelled: true },
        { status: 499 }
      );
    }
    await setTimetable(id, null, "error", userId);
    return NextResponse.json(
      { error: (e as Error).message },
      { status: 500 }
    );
  } finally {
    req.signal.removeEventListener("abort", abortOnDisconnect);
    clearRun(id, controller);
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(["scheduler"]);
  if (auth.error) return auth.error;
  const userId = auth.user.id;
  const { id } = await params;

  const project = await getProject(id, userId);
  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const stopped = cancelRun(id);
  if (stopped) {
    return NextResponse.json({ stopped: true });
  }

  if (project.status === "generating") {
    await setTimetable(id, null, STATUS_AFTER_STOP, userId);
  }
  return NextResponse.json({ stopped: false });
}
