import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { listGeneratedTimetables } from "@/lib/fet/timetableService";

export async function GET() {
  const auth = await requireRole(["scheduler"]);
  if (auth.error) return auth.error;

  try {
    const timetables = await listGeneratedTimetables(auth.user.id);
    return NextResponse.json({ timetables });
  } catch (e) {
    return NextResponse.json(
      { error: (e as Error).message },
      { status: 500 }
    );
  }
}
