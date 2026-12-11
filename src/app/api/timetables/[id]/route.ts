import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import {
  finalizeTimetable,
  getGeneratedTimetableDetail,
  setTentativeTimetable,
} from "@/lib/fet/timetableService";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(["scheduler"]);
  if (auth.error) return auth.error;

  const { id } = await params;
  try {
    const detail = await getGeneratedTimetableDetail(id, auth.user.id);
    if (!detail) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    return NextResponse.json({ timetable: detail });
  } catch (e) {
    return NextResponse.json(
      { error: (e as Error).message },
      { status: 500 }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(["scheduler"]);
  if (auth.error) return auth.error;

  const { id } = await params;
  const body = await req.json().catch(() => ({}));

  try {
    if (typeof body?.name === "string" && body.name.trim()) {
      await db.generatedTimetable.update({
        where: { id },
        data: { name: body.name.trim() },
      });
    }

    if (body?.isFinalized === true) {
      const updated = await finalizeTimetable(id, auth.user.id);
      if (!updated) {
        return NextResponse.json({ error: "Not found" }, { status: 404 });
      }
      return NextResponse.json({ timetable: updated });
    }

    if (typeof body?.isTentative === "boolean") {
      const updated = await setTentativeTimetable(id, body.isTentative);
      if (!updated) {
        return NextResponse.json({ error: "Not found" }, { status: 404 });
      }
      return NextResponse.json({ timetable: updated });
    }

    const row = await db.generatedTimetable.findUnique({ where: { id } });
    if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json(
      { error: (e as Error).message },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(["scheduler"]);
  if (auth.error) return auth.error;

  const { id } = await params;
  try {
    await db.generatedTimetable.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json(
      { error: (e as Error).message },
      { status: 500 }
    );
  }
}
