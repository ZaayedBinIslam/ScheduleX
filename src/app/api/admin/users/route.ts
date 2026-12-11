import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import bcrypt from "bcrypt";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { normalizeRole } from "@/lib/roles";

const CreateUserSchema = z.object({
  name: z.string().trim().min(1).max(200),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8).max(200),
  role: z.enum(["admin", "scheduler", "teacher", "student"]),
  organization: z.string().trim().max(200).optional(),
});

export async function GET() {
  const auth = await requireRole(["admin"]);
  if (auth.error) return auth.error;

  try {
    const users = await db.user.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        email: true,
        organization: true,
        role: true,
        createdAt: true,
        updatedAt: true,
        _count: {
          select: {
            projects: true,
            changeRequests: true,
          },
        },
      },
    });

    const formatted = users.map((u) => ({
      id: u.id,
      name: u.name ?? "Unnamed User",
      email: u.email ?? "",
      organization: u.organization,
      role: normalizeRole(u.role),
      projectsCount: u._count.projects,
      requestsCount: u._count.changeRequests,
      createdAt: u.createdAt.toISOString(),
      updatedAt: u.updatedAt.toISOString(),
    }));

    return NextResponse.json({ users: formatted });
  } catch (e) {
    return NextResponse.json(
      { error: (e as Error).message },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(["admin"]);
  if (auth.error) return auth.error;

  try {
    const body = await req.json().catch(() => null);
    const parsed = CreateUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid user details", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const { name, email, password, role, organization } = parsed.data;
    const existing = await db.user.findUnique({ where: { email } });
    if (existing) {
      return NextResponse.json(
        { error: "A user with this email already exists" },
        { status: 409 }
      );
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const created = await db.user.create({
      data: {
        name,
        email,
        passwordHash,
        role,
        organization: organization || null,
      },
    });

    return NextResponse.json(
      {
        user: {
          id: created.id,
          name: created.name ?? name,
          email: created.email ?? email,
          organization: created.organization,
          role: normalizeRole(created.role),
          projectsCount: 0,
          requestsCount: 0,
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
