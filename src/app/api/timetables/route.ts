import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { listGeneratedTimetables } from "@/lib/fet/timetableService";

export async function GET(req: NextRequest) {
  const auth = await requireRole(["scheduler"]);
  if (auth.error) return auth.error;

  try {
    const projectId = req.nextUrl.searchParams.get("projectId") || undefined;
    const timetables = await listGeneratedTimetables(auth.user.id, projectId);
    return NextResponse.json({ timetables });
  } catch (e) {
    return NextResponse.json(
      { error: (e as Error).message },
      { status: 500 }
    );
  }
}
