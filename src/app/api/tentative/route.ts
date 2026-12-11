import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getActiveTentativeTimetable } from "@/lib/fet/timetableService";

export async function GET() {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  try {
    const tentative = await getActiveTentativeTimetable();
    return NextResponse.json({ tentative });
  } catch (e) {
    return NextResponse.json(
      { error: (e as Error).message },
      { status: 500 }
    );
  }
}
