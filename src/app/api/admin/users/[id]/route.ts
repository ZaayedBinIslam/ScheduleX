import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import bcrypt from "bcrypt";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { normalizeRole } from "@/lib/roles";

const UpdateUserSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  role: z.enum(["admin", "scheduler", "teacher", "student"]).optional(),
  organization: z.string().trim().max(200).nullable().optional(),
  password: z.string().min(8).max(200).optional(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(["admin"]);
  if (auth.error) return auth.error;

  const { id } = await params;
  const body = await req.json().catch(() => null);
  const parsed = UpdateUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid update fields", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  if (id === auth.user.id && parsed.data.role && parsed.data.role !== "admin") {
    return NextResponse.json(
      { error: "You cannot remove your own Admin role while signed in." },
      { status: 400 }
    );
  }

  try {
    const data: Record<string, unknown> = {};
    if (parsed.data.name !== undefined) data.name = parsed.data.name;
    if (parsed.data.role !== undefined) data.role = parsed.data.role;
    if (parsed.data.organization !== undefined) {
      data.organization = parsed.data.organization || null;
    }
    if (parsed.data.password) {
      data.passwordHash = await bcrypt.hash(parsed.data.password, 10);
    }

    const updated = await db.user.update({
      where: { id },
      data,
      include: {
        _count: { select: { projects: true, changeRequests: true } },
      },
    });

    return NextResponse.json({
      user: {
        id: updated.id,
        name: updated.name ?? "Unnamed User",
        email: updated.email ?? "",
        organization: updated.organization,
        role: normalizeRole(updated.role),
        projectsCount: updated._count.projects,
        requestsCount: updated._count.changeRequests,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
    });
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
  const auth = await requireRole(["admin"]);
  if (auth.error) return auth.error;

  const { id } = await params;
  if (id === auth.user.id) {
    return NextResponse.json(
      { error: "You cannot delete your own active Admin account." },
      { status: 400 }
    );
  }

  try {
    await db.user.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json(
      { error: (e as Error).message },
      { status: 500 }
    );
  }
}
