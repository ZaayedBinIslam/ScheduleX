import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth, requireRole } from "@/lib/auth";
import {
  bindPortalResource,
  getActiveTentativeTimetable,
  getPortalBinding,
  PortalBindingError,
} from "@/lib/fet/timetableService";

const BindResourceSchema = z.object({
  timetableId: z.string().min(1),
  resourceId: z.string().min(1),
});

export async function GET() {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  try {
    const tentative = await getActiveTentativeTimetable();
    if (!tentative) {
      return NextResponse.json({ tentative: null });
    }

    const binding =
      auth.user.role === "teacher" || auth.user.role === "student"
        ? await getPortalBinding(auth.user.id, tentative.timetableId)
        : null;

    return NextResponse.json({
      tentative: {
        ...tentative,
        binding,
      },
    });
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
    const parsed = BindResourceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid binding payload", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const binding = await bindPortalResource({
      userId: auth.user.id,
      role: auth.user.role === "student" ? "student" : "teacher",
      timetableId: parsed.data.timetableId,
      resourceId: parsed.data.resourceId,
    });

    return NextResponse.json({ binding }, { status: 201 });
  } catch (e) {
    if (e instanceof PortalBindingError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    return NextResponse.json(
      { error: (e as Error).message },
      { status: 500 }
    );
  }
}
