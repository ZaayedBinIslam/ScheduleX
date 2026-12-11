import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth, requireRole } from "@/lib/auth";
import {
  ChangeRequestError,
  resolveChangeRequest,
} from "@/lib/fet/timetableService";

const ResolveSchema = z.object({
  action: z.enum(["approve", "deny"]),
  schedulerNote: z.string().trim().max(500).optional(),
  toRoom: z.string().optional(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(["scheduler"]);
  if (auth.error) return auth.error;

  const { id } = await params;
  const body = await req.json().catch(() => null);
  const parsed = ResolveSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid resolution payload", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  try {
    const resolved = await resolveChangeRequest({
      requestId: id,
      schedulerId: auth.user.id,
      action: parsed.data.action,
      schedulerNote: parsed.data.schedulerNote,
      toRoom: parsed.data.toRoom,
    });
    if (!resolved) {
      return NextResponse.json({ error: "Request not found" }, { status: 404 });
    }
    return NextResponse.json({ request: resolved });
  } catch (e) {
    if (e instanceof ChangeRequestError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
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
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const { id } = await params;
  try {
    const row = await db.timetableChangeRequest.findUnique({ where: { id } });
    if (!row) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    if (
      auth.user.role !== "scheduler" &&
      (row.requesterId !== auth.user.id || row.status !== "pending")
    ) {
      return NextResponse.json(
        { error: "Only pending requests owned by you can be cancelled." },
        { status: 403 }
      );
    }
    await db.timetableChangeRequest.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof ChangeRequestError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    return NextResponse.json(
      { error: (e as Error).message },
      { status: 500 }
    );
  }
}
