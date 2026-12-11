import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth, requireRole } from "@/lib/auth";
import {
  activityBelongsToBoundResource,
  getActiveTentativeTimetable,
  getPortalBinding,
  listChangeRequestsForRequester,
  listChangeRequestsForScheduler,
} from "@/lib/fet/timetableService";

const CreateChangeRequestSchema = z.object({
  timetableId: z.string().min(1),
  resourceKind: z.enum(["teacher", "student"]),
  resourceId: z.string().min(1),
  resourceLabel: z.string().trim().min(1).max(200),
  activityId: z.number().int(),
  toDay: z.string().min(1),
  toHour: z.string().min(1),
  toRoom: z.string().optional(),
  swapWithActivityId: z.number().int().nullable().optional(),
  reason: z.string().trim().max(500).optional(),
});

export async function GET() {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  try {
    if (auth.user.role === "scheduler") {
      const requests = await listChangeRequestsForScheduler(auth.user.id);
      return NextResponse.json({ requests });
    }

    const tentative = await getActiveTentativeTimetable();
    if (!tentative) {
      return NextResponse.json({ requests: [] });
    }

    const requests = await listChangeRequestsForRequester(
      tentative.timetableId,
      auth.user.id
    );
    return NextResponse.json({ requests });
  } catch (e) {
    return NextResponse.json(
      { error: (e as Error).message },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(["teacher", "student"]);
  if (auth.error) return auth.error;

  try {
    const body = await req.json().catch(() => null);
    const parsed = CreateChangeRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid change request payload", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const tentative = await getActiveTentativeTimetable();
    if (!tentative || tentative.timetableId !== parsed.data.timetableId) {
      return NextResponse.json(
        { error: "This tentative timetable is no longer active. Please refresh." },
        { status: 409 }
      );
    }

    if (tentative.isFinalized) {
      return NextResponse.json(
        {
          error:
            "This timetable has been finalized by the Scheduler. Change requests are denied.",
        },
        { status: 403 }
      );
    }

    const binding = await getPortalBinding(auth.user.id, tentative.timetableId);
    if (!binding) {
      return NextResponse.json(
        {
          error:
            "Please select and bind your teacher profile or student group before requesting schedule changes.",
        },
        { status: 403 }
      );
    }

    if (
      binding.resourceId !== parsed.data.resourceId ||
      binding.resourceKind !== parsed.data.resourceKind
    ) {
      return NextResponse.json(
        {
          error: `Your account is bound to "${binding.resourceLabel}" for this timetable period. You cannot submit requests for other schedules.`,
        },
        { status: 403 }
      );
    }

    const entry = tentative.timetable.entries.find(
      (e) => e.activityId === parsed.data.activityId
    );
    if (!entry) {
      return NextResponse.json(
        { error: "Selected class period was not found in the tentative timetable." },
        { status: 404 }
      );
    }

    if (!activityBelongsToBoundResource(tentative.project, entry, binding)) {
      return NextResponse.json(
        {
          error: `You can only submit change requests for classes belonging to "${binding.resourceLabel}".`,
        },
        { status: 403 }
      );
    }

    if (
      entry.day === parsed.data.toDay &&
      entry.hour === parsed.data.toHour
    ) {
      return NextResponse.json(
        { error: "Target period is identical to the current period." },
        { status: 400 }
      );
    }

    const created = await db.timetableChangeRequest.create({
      data: {
        timetableId: tentative.timetableId,
        requesterId: auth.user.id,
        requesterRole: auth.user.role,
        requesterName: auth.user.name || auth.user.email || "Portal User",
        resourceKind: binding.resourceKind,
        resourceId: binding.resourceId,
        resourceLabel: binding.resourceLabel,
        activityId: entry.activityId,
        subjectName: entry.subjectName || `Activity #${entry.activityId}`,
        fromDay: entry.day,
        fromHour: entry.hour,
        fromRoom: entry.room,
        toDay: parsed.data.toDay,
        toHour: parsed.data.toHour,
        toRoom: parsed.data.toRoom ?? entry.room,
        swapWithActivityId: parsed.data.swapWithActivityId ?? null,
        reason: parsed.data.reason || null,
        status: "pending",
      },
    });

    return NextResponse.json(
      {
        request: {
          ...created,
          resolvedAt: null,
          createdAt: created.createdAt.toISOString(),
          updatedAt: created.updatedAt.toISOString(),
        },
      },
      { status: 201 }
    );
  } catch (e) {
    return NextResponse.json(
      { error: (e as Error).message },
      { status: 500 }
    );
  }
}
