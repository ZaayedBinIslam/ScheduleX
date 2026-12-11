import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import type { Project, Timetable } from "./types";
import {
  computeProjectSummaryMeta,
  parseMongoDate,
  parseSummaryStats,
  saveProjectSummaryMeta,
  type ProjectSummary,
  type ProjectSummaryStats,
} from "./mongoMeta";

export type { ProjectSummary, ProjectSummaryStats };

// Prisma throws P2025 when an update/delete targets a row that doesn't exist.
// Anything else — a dropped connection, an unreachable cluster — must not be
// reported to the caller as "not found", so we only swallow P2025 and rethrow
// the rest. This matters more on MongoDB than it did on a local SQLite file.
function isRecordNotFound(e: unknown): boolean {
  return e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2025";
}

// Serialize/deserialize a Project to/from DB rows.
type ProjectRow = {
  id: string;
  name: string;
  data: string;
  timetable: string | null;
  status: string;
  createdAt: Date;
  updatedAt: Date;
};

function rowToProject(row: ProjectRow): Project {
  const data = JSON.parse(row.data) as Partial<Project>;
  const tt = row.timetable ? (JSON.parse(row.timetable) as Timetable) : null;
  return {
    id: row.id,
    name: row.name,
    institution: data.institution ?? { name: "", comments: "" },
    days: data.days ?? [],
    hours: data.hours ?? [],
    teachers: data.teachers ?? [],
    subjects: data.subjects ?? [],
    activityTags: data.activityTags ?? [],
    students: data.students ?? [],
    activities: data.activities ?? [],
    rooms: data.rooms ?? [],
    timeConstraints: data.timeConstraints ?? [],
    spaceConstraints: data.spaceConstraints ?? [],
    timetable: tt,
    status: (row.status as Project["status"]) ?? "draft",
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

// Every function below takes the id of the signed-in user and scopes its query
// by it. A project belonging to someone else is indistinguishable from one that
// does not exist, so callers can keep returning a plain 404 without leaking
// whether the id is real.

interface RawProjectMetaDoc {
  _id: string;
  name?: string;
  status?: string;
  institutionName?: string;
  summaryStats?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export async function listProjects(userId: string): Promise<ProjectSummary[]> {
  const raw = await db.project.aggregateRaw({
    pipeline: [
      { $match: { userId } },
      { $sort: { updatedAt: -1 } },
      { $project: { data: 0, timetable: 0 } },
    ],
  });

  const docs = Array.isArray(raw) ? (raw as unknown as RawProjectMetaDoc[]) : [];
  const missingIds = docs
    .filter((d) => !parseSummaryStats(d.summaryStats))
    .map((d) => String(d._id));

  const backfilled = new Map<
    string,
    { institutionName: string; summaryStats: ProjectSummaryStats }
  >();

  if (missingIds.length > 0) {
    const fullRows = await db.project.findMany({
      where: { id: { in: missingIds } },
      select: { id: true, data: true },
    });
    for (const r of fullRows) {
      let parsed: Partial<Project> = {};
      try {
        parsed = JSON.parse(r.data) as Partial<Project>;
      } catch {
        parsed = {};
      }
      const meta = computeProjectSummaryMeta(parsed);
      backfilled.set(r.id, meta);
      await saveProjectSummaryMeta(r.id, meta).catch(() => {});
    }
  }

  return docs.map((d) => {
    const id = String(d._id);
    const fallback = backfilled.get(id);
    const parsedStats = parseSummaryStats(d.summaryStats);
    const stats: ProjectSummaryStats = parsedStats
      ? parsedStats
      : fallback?.summaryStats ?? {
          teachers: 0,
          subjects: 0,
          activities: 0,
          rooms: 0,
          subgroups: 0,
          days: 0,
          hours: 0,
        };
    return {
      id,
      name: d.name ?? "Untitled",
      institutionName:
        typeof d.institutionName === "string"
          ? d.institutionName
          : fallback?.institutionName ?? "",
      status: (d.status as Project["status"]) ?? "draft",
      stats,
      createdAt: parseMongoDate(d.createdAt),
      updatedAt: parseMongoDate(d.updatedAt),
    };
  });
}

export async function getProject(
  id: string,
  userId: string
): Promise<Project | null> {
  const row = await db.project.findFirst({ where: { id, userId } });
  return row ? rowToProject(row) : null;
}

export async function createProject(
  project: Project,
  userId: string
): Promise<Project> {
  const {
    id: _id,
    timetable: _tt,
    status: _st,
    name: _n,
    createdAt: _c,
    updatedAt: _u,
    ...dataOnly
  } = project;
  const row = await db.project.create({
    data: {
      name: project.name,
      data: JSON.stringify(dataOnly),
      timetable: project.timetable ? JSON.stringify(project.timetable) : null,
      status: project.status,
      userId,
    },
  });
  await saveProjectSummaryMeta(row.id, computeProjectSummaryMeta(project)).catch(
    () => {}
  );
  return rowToProject(row);
}

export async function updateProject(
  id: string,
  project: Project,
  userId: string
): Promise<Project | null> {
  const {
    id: _id,
    timetable: _tt,
    status: _st,
    name: _n,
    createdAt: _c,
    updatedAt: _u,
    ...dataOnly
  } = project;
  try {
    const row = await db.project.update({
      where: { id, userId },
      data: {
        name: project.name,
        data: JSON.stringify(dataOnly),
        timetable: project.timetable ? JSON.stringify(project.timetable) : null,
        status: project.status,
      },
    });
    await saveProjectSummaryMeta(
      row.id,
      computeProjectSummaryMeta(project)
    ).catch(() => {});
    return rowToProject(row);
  } catch (e) {
    if (isRecordNotFound(e)) return null;
    throw e;
  }
}

export async function deleteProject(
  id: string,
  userId: string
): Promise<boolean> {
  try {
    await db.project.delete({ where: { id, userId } });
    return true;
  } catch (e) {
    if (isRecordNotFound(e)) return false;
    throw e;
  }
}

export async function setTimetable(
  id: string,
  timetable: Timetable | null,
  status: Project["status"],
  userId: string
): Promise<Project | null> {
  try {
    const row = await db.project.update({
      where: { id, userId },
      data: {
        timetable: timetable ? JSON.stringify(timetable) : null,
        status,
      },
    });
    return rowToProject(row);
  } catch (e) {
    if (isRecordNotFound(e)) return null;
    throw e;
  }
}
