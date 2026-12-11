import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import type { Project, Timetable, TimetableEntry } from "./types";
import {
  applyMove,
  applySwap,
  checkMove,
  checkSwap,
  entryMatchesStudentSet,
  findConflicts,
  studentResources,
  teacherResources,
  type Conflict,
} from "./timetable-utils";
import {
  extractTimetableCounts,
  parseMongoDate,
  saveTimetableSummaryMeta,
} from "./mongoMeta";

export interface GeneratedTimetableSummary {
  id: string;
  projectId: string;
  projectName: string;
  institutionName: string;
  name: string;
  engine: "fet" | "fallback";
  isTentative: boolean;
  isFinalized: boolean;
  finalizedAt: string | null;
  scheduledCount: number;
  unassignedCount: number;
  pendingRequestsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface GeneratedTimetableDetail {
  id: string;
  projectId: string;
  name: string;
  isTentative: boolean;
  isFinalized: boolean;
  project: Project;
  timetable: Timetable;
}

export interface PortalResourceBinding {
  id: string;
  userId: string;
  timetableId: string;
  role: "teacher" | "student";
  resourceKind: "teacher" | "student";
  resourceId: string;
  resourceLabel: string;
  createdAt: string;
}

export interface ChangeRequestRecord {
  id: string;
  timetableId: string;
  timetableName?: string;
  projectName?: string;
  requesterId: string;
  requesterRole: "teacher" | "student";
  requesterName: string;
  resourceKind: "teacher" | "student";
  resourceId: string;
  resourceLabel: string;
  activityId: number;
  subjectName: string;
  fromDay: string;
  fromHour: string;
  fromRoom: string;
  toDay: string;
  toHour: string;
  toRoom: string;
  swapWithActivityId: number | null;
  swapSubjectName?: string | null;
  reason: string | null;
  schedulerNote: string | null;
  status: "pending" | "approved" | "denied";
  liveConflicts?: Conflict[];
  staleSlotWarning?: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

function deserializeProject(
  row: {
    id: string;
    name: string;
    data: string;
    timetable: string | null;
    status: string;
    createdAt: Date;
    updatedAt: Date;
  },
  overrideTimetable?: Timetable | null
): Project {
  const data = JSON.parse(row.data) as Partial<Project>;
  const tt =
    overrideTimetable !== undefined
      ? overrideTimetable
      : row.timetable
        ? (JSON.parse(row.timetable) as Timetable)
        : null;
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

/**
 * Record a newly generated timetable in `GeneratedTimetable`.
 */
export async function recordGeneratedTimetable(params: {
  projectId: string;
  userId: string;
  projectName: string;
  institutionName?: string;
  timetable: Timetable;
}) {
  const existingCount = await db.generatedTimetable.count({
    where: { projectId: params.projectId },
  });
  const label = `${params.projectName || "Untitled Project"} — Run #${existingCount + 1}`;
  const created = await db.generatedTimetable.create({
    data: {
      projectId: params.projectId,
      userId: params.userId,
      name: label,
      engine: params.timetable.engine,
      timetable: JSON.stringify(params.timetable),
      isTentative: false,
    },
  });
  const counts = extractTimetableCounts(params.timetable);
  await saveTimetableSummaryMeta(created.id, {
    institutionName: params.institutionName,
    ...counts,
  }).catch(() => {});
  return created;
}

/**
 * When a scheduler edits and saves `Project.timetable` in the Timetable Editor,
 * sync those edits into the project's active tentative (or most recent) GeneratedTimetable.
 */
export async function syncProjectTimetableEdit(params: {
  projectId: string;
  userId: string;
  projectName: string;
  timetable: Timetable | null;
}) {
  if (!params.timetable) return;
  const counts = extractTimetableCounts(params.timetable);

  const tentative = await db.generatedTimetable.findFirst({
    where: { projectId: params.projectId, isTentative: true },
    select: { id: true },
    orderBy: { updatedAt: "desc" },
  });
  if (tentative) {
    await db.generatedTimetable.update({
      where: { id: tentative.id },
      data: {
        timetable: JSON.stringify(params.timetable),
        engine: params.timetable.engine,
      },
    });
    await saveTimetableSummaryMeta(tentative.id, counts).catch(() => {});
    return;
  }

  const latest = await db.generatedTimetable.findFirst({
    where: { projectId: params.projectId },
    select: { id: true },
    orderBy: { createdAt: "desc" },
  });
  if (latest) {
    await db.generatedTimetable.update({
      where: { id: latest.id },
      data: {
        timetable: JSON.stringify(params.timetable),
        engine: params.timetable.engine,
      },
    });
    await saveTimetableSummaryMeta(latest.id, counts).catch(() => {});
  } else {
    await recordGeneratedTimetable({
      projectId: params.projectId,
      userId: params.userId,
      projectName: params.projectName,
      timetable: params.timetable,
    });
  }
}

/**
 * Ensure any legacy Project that already has a `timetable` JSON gets at least
 * one `GeneratedTimetable` row so it appears in the Scheduler's Timetables list.
 * Uses a lightweight projection so we never download project/timetable blobs
 * unless a legacy project actually has zero GeneratedTimetable rows.
 */
export async function ensureBackfilledTimetables(userId: string) {
  const candidates = await db.project.findMany({
    where: {
      userId,
      NOT: { timetable: null },
    },
    select: {
      id: true,
      _count: { select: { generatedTimetables: true } },
    },
  });

  const missingIds = candidates
    .filter((p) => p._count.generatedTimetables === 0)
    .map((p) => p.id);

  if (missingIds.length === 0) return;

  const projectsToBackfill = await db.project.findMany({
    where: { id: { in: missingIds } },
    select: {
      id: true,
      name: true,
      timetable: true,
    },
  });

  for (const p of projectsToBackfill) {
    if (!p.timetable) continue;
    let parsed: Timetable | null = null;
    try {
      parsed = JSON.parse(p.timetable) as Timetable;
    } catch {
      parsed = null;
    }
    if (parsed && parsed.entries?.length > 0) {
      const created = await db.generatedTimetable.create({
        data: {
          projectId: p.id,
          userId,
          name: `${p.name || "Untitled"} — Run #1`,
          engine: parsed.engine ?? "fallback",
          timetable: p.timetable,
          isTentative: false,
        },
      });
      await saveTimetableSummaryMeta(
        created.id,
        extractTimetableCounts(parsed)
      ).catch(() => {});
    }
  }
}

interface RawTimetableSummaryDoc {
  _id: string;
  projectId: string;
  name?: string;
  engine?: string;
  isTentative?: boolean;
  isFinalized?: boolean;
  finalizedAt?: unknown;
  institutionName?: string;
  scheduledCount?: number;
  unassignedCount?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
  projectDoc?: Array<{ name?: string; institutionName?: string }>;
  pendingReqs?: Array<{ _id: string }>;
}

export async function listGeneratedTimetables(
  userId: string,
  projectId?: string
): Promise<GeneratedTimetableSummary[]> {
  if (!projectId) {
    await ensureBackfilledTimetables(userId);
  }

  const match: Prisma.InputJsonObject = projectId
    ? {
        $or: [{ userId }, { isTentative: true }],
        projectId,
      }
    : {
        $or: [{ userId }, { isTentative: true }],
      };

  const raw = await db.generatedTimetable.aggregateRaw({
    pipeline: [
      { $match: match },
      { $sort: { isTentative: -1, createdAt: -1 } },
      { $project: { timetable: 0 } },
      {
        $lookup: {
          from: "Project",
          let: { pid: "$projectId" },
          pipeline: [
            { $match: { $expr: { $eq: ["$_id", "$$pid"] } } },
            { $project: { name: 1, institutionName: 1 } },
          ],
          as: "projectDoc",
        },
      },
      {
        $lookup: {
          from: "TimetableChangeRequest",
          let: { tid: "$_id" },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $eq: ["$timetableId", "$$tid"] },
                    { $eq: ["$status", "pending"] },
                  ],
                },
              },
            },
            { $project: { _id: 1 } },
          ],
          as: "pendingReqs",
        },
      },
    ],
  });

  const docs = Array.isArray(raw)
    ? (raw as unknown as RawTimetableSummaryDoc[])
    : [];

  // Auto-backfill cached counts once for any legacy rows missing them
  const missingMetaIds = docs
    .filter(
      (d) =>
        typeof d.scheduledCount !== "number" ||
        typeof d.unassignedCount !== "number"
    )
    .map((d) => String(d._id));

  const backfilledMeta = new Map<
    string,
    { scheduledCount: number; unassignedCount: number; institutionName?: string }
  >();

  if (missingMetaIds.length > 0) {
    const legacyRows = await db.generatedTimetable.findMany({
      where: { id: { in: missingMetaIds } },
      select: { id: true, timetable: true },
    });
    for (const r of legacyRows) {
      let counts = { scheduledCount: 0, unassignedCount: 0 };
      try {
        const parsed = JSON.parse(r.timetable) as Timetable;
        counts = extractTimetableCounts(parsed);
      } catch {
        /* ignore */
      }
      backfilledMeta.set(r.id, counts);
      await saveTimetableSummaryMeta(r.id, counts).catch(() => {});
    }
  }

  return docs.map((d) => {
    const id = String(d._id);
    const projInfo = d.projectDoc?.[0];
    const fallback = backfilledMeta.get(id);
    const institutionName =
      typeof d.institutionName === "string" && d.institutionName
        ? d.institutionName
        : typeof projInfo?.institutionName === "string"
          ? projInfo.institutionName
          : "";

    return {
      id,
      projectId: d.projectId,
      projectName: projInfo?.name ?? "Untitled Project",
      institutionName,
      name: d.name ?? "Untitled Timetable",
      engine: (d.engine === "fet" ? "fet" : "fallback") as "fet" | "fallback",
      isTentative: Boolean(d.isTentative),
      isFinalized: Boolean(d.isFinalized),
      finalizedAt: d.finalizedAt ? parseMongoDate(d.finalizedAt) : null,
      scheduledCount:
        typeof d.scheduledCount === "number"
          ? d.scheduledCount
          : fallback?.scheduledCount ?? 0,
      unassignedCount:
        typeof d.unassignedCount === "number"
          ? d.unassignedCount
          : fallback?.unassignedCount ?? 0,
      pendingRequestsCount: d.pendingReqs?.length ?? 0,
      createdAt: parseMongoDate(d.createdAt),
      updatedAt: parseMongoDate(d.updatedAt),
    };
  });
}

export async function getGeneratedTimetableDetail(
  id: string,
  userId: string
): Promise<GeneratedTimetableDetail | null> {
  const row = await db.generatedTimetable.findFirst({
    where: {
      id,
      OR: [{ userId }, { isTentative: true }],
    },
    include: { project: true },
  });
  if (!row) return null;

  const tt = JSON.parse(row.timetable) as Timetable;
  const proj = deserializeProject(row.project, tt);
  return {
    id: row.id,
    projectId: row.projectId,
    name: row.name,
    isTentative: row.isTentative,
    isFinalized: Boolean(row.isFinalized),
    project: proj,
    timetable: tt,
  };
}

async function getTimetableSummaryById(
  id: string
): Promise<GeneratedTimetableSummary | null> {
  const raw = await db.generatedTimetable.aggregateRaw({
    pipeline: [
      { $match: { _id: id } },
      { $project: { timetable: 0 } },
      {
        $lookup: {
          from: "Project",
          let: { pid: "$projectId" },
          pipeline: [
            { $match: { $expr: { $eq: ["$_id", "$$pid"] } } },
            { $project: { name: 1, institutionName: 1 } },
          ],
          as: "projectDoc",
        },
      },
      {
        $lookup: {
          from: "TimetableChangeRequest",
          let: { tid: "$_id" },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $eq: ["$timetableId", "$$tid"] },
                    { $eq: ["$status", "pending"] },
                  ],
                },
              },
            },
            { $project: { _id: 1 } },
          ],
          as: "pendingReqs",
        },
      },
    ],
  });

  const d = Array.isArray(raw)
    ? (raw[0] as unknown as RawTimetableSummaryDoc | undefined)
    : undefined;
  if (!d) return null;

  const projInfo = d.projectDoc?.[0];
  return {
    id: String(d._id),
    projectId: d.projectId,
    projectName: projInfo?.name ?? "Untitled Project",
    institutionName:
      typeof d.institutionName === "string" && d.institutionName
        ? d.institutionName
        : typeof projInfo?.institutionName === "string"
          ? projInfo.institutionName
          : "",
    name: d.name ?? "Untitled Timetable",
    engine: (d.engine === "fet" ? "fet" : "fallback") as "fet" | "fallback",
    isTentative: Boolean(d.isTentative),
    isFinalized: Boolean(d.isFinalized),
    finalizedAt: d.finalizedAt ? parseMongoDate(d.finalizedAt) : null,
    scheduledCount: typeof d.scheduledCount === "number" ? d.scheduledCount : 0,
    unassignedCount:
      typeof d.unassignedCount === "number" ? d.unassignedCount : 0,
    pendingRequestsCount: d.pendingReqs?.length ?? 0,
    createdAt: parseMongoDate(d.createdAt),
    updatedAt: parseMongoDate(d.updatedAt),
  };
}

export async function setTentativeTimetable(
  id: string,
  isTentative: boolean
): Promise<GeneratedTimetableSummary | null> {
  const target = await db.generatedTimetable.findUnique({
    where: { id },
    select: {
      id: true,
      projectId: true,
      timetable: isTentative,
    },
  });
  if (!target) return null;

  if (isTentative) {
    await db.generatedTimetable.updateMany({
      where: { isTentative: true, NOT: { id } },
      data: { isTentative: false, isFinalized: false, finalizedAt: null },
    });
  }

  await db.generatedTimetable.update({
    where: { id },
    data: {
      isTentative,
      isFinalized: false,
      finalizedAt: null,
    },
    select: { id: true },
  });

  // Sync the parent Project's active timetable when publishing as tentative
  if (isTentative && typeof target.timetable === "string") {
    await db.project.update({
      where: { id: target.projectId },
      data: {
        timetable: target.timetable,
        status: "generated",
      },
      select: { id: true },
    });
  }

  return getTimetableSummaryById(id);
}

export async function finalizeTimetable(
  id: string,
  schedulerId: string
): Promise<GeneratedTimetableSummary | null> {
  const target = await db.generatedTimetable.findUnique({
    where: { id },
    select: {
      id: true,
      projectId: true,
      timetable: true,
    },
  });
  if (!target) return null;

  const now = new Date();

  // Ensure no other timetable remains active tentative
  await db.generatedTimetable.updateMany({
    where: { isTentative: true, NOT: { id } },
    data: { isTentative: false, isFinalized: false, finalizedAt: null },
  });

  // Automatically deny any remaining pending change requests on this timetable
  await db.timetableChangeRequest.updateMany({
    where: {
      timetableId: id,
      status: "pending",
    },
    data: {
      status: "denied",
      schedulerNote: "Timetable finalized — pending change requests are closed.",
      resolvedAt: now,
      resolvedById: schedulerId,
    },
  });

  await db.generatedTimetable.update({
    where: { id },
    data: {
      isTentative: true,
      isFinalized: true,
      finalizedAt: now,
    },
    select: { id: true },
  });

  await db.project.update({
    where: { id: target.projectId },
    data: {
      timetable: target.timetable,
      status: "generated",
    },
    select: { id: true },
  });

  return getTimetableSummaryById(id);
}

export async function getActiveTentativeTimetable(): Promise<{
  timetableId: string;
  timetableName: string;
  isFinalized: boolean;
  finalizedAt: string | null;
  updatedAt: string;
  project: Project;
  timetable: Timetable;
} | null> {
  const row = await db.generatedTimetable.findFirst({
    where: { isTentative: true },
    include: { project: true },
    orderBy: { updatedAt: "desc" },
  });
  if (!row) return null;
  const tt = JSON.parse(row.timetable) as Timetable;
  const proj = deserializeProject(row.project, tt);
  return {
    timetableId: row.id,
    timetableName: row.name,
    isFinalized: Boolean(row.isFinalized),
    finalizedAt: row.finalizedAt ? row.finalizedAt.toISOString() : null,
    updatedAt: row.updatedAt.toISOString(),
    project: proj,
    timetable: tt,
  };
}

export async function getPortalBinding(
  userId: string,
  timetableId: string
): Promise<PortalResourceBinding | null> {
  const row = await db.portalBinding.findUnique({
    where: {
      userId_timetableId: {
        userId,
        timetableId,
      },
    },
  });
  if (!row) return null;
  return {
    id: row.id,
    userId: row.userId,
    timetableId: row.timetableId,
    role: (row.role === "student" ? "student" : "teacher") as "teacher" | "student",
    resourceKind: (row.resourceKind === "student" ? "student" : "teacher") as
      | "teacher"
      | "student",
    resourceId: row.resourceId,
    resourceLabel: row.resourceLabel,
    createdAt: row.createdAt.toISOString(),
  };
}

export class PortalBindingError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export async function bindPortalResource(params: {
  userId: string;
  role: "teacher" | "student";
  timetableId: string;
  resourceId: string;
}): Promise<PortalResourceBinding> {
  const active = await getActiveTentativeTimetable();
  if (!active || active.timetableId !== params.timetableId) {
    throw new PortalBindingError(
      "This timetable is no longer active. Please refresh the page.",
      409
    );
  }

  const existing = await getPortalBinding(params.userId, params.timetableId);
  if (existing) {
    throw new PortalBindingError(
      `Your account is already bound to "${existing.resourceLabel}" for this timetable period.`,
      409
    );
  }

  let resourceLabel = "";
  if (params.role === "teacher") {
    const teachers = teacherResources(active.project);
    const match = teachers.find((t) => t.id === params.resourceId);
    if (!match) {
      throw new PortalBindingError(
        "Selected teacher was not found in this timetable.",
        404
      );
    }
    resourceLabel = match.label;
  } else {
    const students = studentResources(active.project);
    const match = students.find((s) => s.id === params.resourceId);
    if (!match) {
      throw new PortalBindingError(
        "Selected student group was not found in this timetable.",
        404
      );
    }
    resourceLabel = match.label;
  }

  const created = await db.portalBinding.create({
    data: {
      userId: params.userId,
      timetableId: params.timetableId,
      role: params.role,
      resourceKind: params.role,
      resourceId: params.resourceId,
      resourceLabel,
    },
  });

  return {
    id: created.id,
    userId: created.userId,
    timetableId: created.timetableId,
    role: params.role,
    resourceKind: params.role,
    resourceId: created.resourceId,
    resourceLabel: created.resourceLabel,
    createdAt: created.createdAt.toISOString(),
  };
}

export function activityBelongsToBoundResource(
  project: Project,
  entry: TimetableEntry,
  binding: { resourceKind: "teacher" | "student"; resourceId: string }
): boolean {
  if (binding.resourceKind === "teacher") {
    return entry.teacherIds.includes(binding.resourceId);
  }
  return entryMatchesStudentSet(project, entry.studentIds, binding.resourceId);
}

export function evaluateRequestConflicts(
  project: Project,
  entries: TimetableEntry[],
  req: {
    activityId: number;
    fromDay: string;
    fromHour: string;
    toDay: string;
    toHour: string;
    toRoom: string;
    swapWithActivityId: number | null;
  }
): { conflicts: Conflict[]; staleWarning: string | null; swapSubjectName: string | null } {
  const entry = entries.find((e) => e.activityId === req.activityId);
  if (!entry) {
    return {
      conflicts: [],
      staleWarning: `Activity #${req.activityId} no longer exists in this timetable.`,
      swapSubjectName: null,
    };
  }

  let staleWarning: string | null = null;
  if (entry.day !== req.fromDay || entry.hour !== req.fromHour) {
    staleWarning = `Activity #${req.activityId} has since moved to ${entry.day} ${entry.hour}.`;
  }

  if (req.swapWithActivityId != null) {
    const partner = entries.find((e) => e.activityId === req.swapWithActivityId);
    if (!partner) {
      return {
        conflicts: checkMove(project, entries, entry, req.toDay, req.toHour),
        staleWarning:
          staleWarning ??
          `Swap target activity #${req.swapWithActivityId} is no longer present.`,
        swapSubjectName: null,
      };
    }
    return {
      conflicts: checkSwap(project, entries, entry, partner),
      staleWarning,
      swapSubjectName: partner.subjectName,
    };
  }

  const others = entries.filter((e) => e.activityId !== entry.activityId);
  const conflicts = findConflicts(
    project,
    entry,
    req.toDay,
    req.toHour,
    req.toRoom || entry.room,
    others
  );
  return { conflicts, staleWarning, swapSubjectName: null };
}

export async function listChangeRequestsForScheduler(
  userId: string
): Promise<ChangeRequestRecord[]> {
  const rows = await db.timetableChangeRequest.findMany({
    where: {
      timetable: {
        OR: [{ userId }, { isTentative: true }],
      },
    },
    select: {
      id: true,
      timetableId: true,
      requesterId: true,
      requesterRole: true,
      requesterName: true,
      resourceKind: true,
      resourceId: true,
      resourceLabel: true,
      activityId: true,
      subjectName: true,
      fromDay: true,
      fromHour: true,
      fromRoom: true,
      toDay: true,
      toHour: true,
      toRoom: true,
      swapWithActivityId: true,
      reason: true,
      schedulerNote: true,
      status: true,
      resolvedAt: true,
      createdAt: true,
      updatedAt: true,
      timetable: {
        select: {
          name: true,
          project: { select: { name: true } },
        },
      },
    },
    orderBy: [{ createdAt: "desc" }],
  });

  // Only fetch heavy timetable + project JSON ONCE per unique timetableId
  // that actually has pending requests requiring live conflict evaluation.
  const pendingTimetableIds = Array.from(
    new Set(rows.filter((r) => r.status === "pending").map((r) => r.timetableId))
  );

  const cache = new Map<string, { project: Project; timetable: Timetable }>();
  if (pendingTimetableIds.length > 0) {
    const ttRows = await db.generatedTimetable.findMany({
      where: { id: { in: pendingTimetableIds } },
      select: {
        id: true,
        timetable: true,
        project: {
          select: {
            id: true,
            name: true,
            data: true,
            status: true,
            createdAt: true,
            updatedAt: true,
          },
        },
      },
    });
    for (const row of ttRows) {
      const tt = JSON.parse(row.timetable) as Timetable;
      const proj = deserializeProject(
        { ...row.project, timetable: null },
        tt
      );
      cache.set(row.id, { project: proj, timetable: tt });
    }
  }

  const mapped = rows.map((r) => {
    const ctx = r.status === "pending" ? cache.get(r.timetableId) : undefined;

    const analysis =
      r.status === "pending" && ctx
        ? evaluateRequestConflicts(ctx.project, ctx.timetable.entries, {
            activityId: r.activityId,
            fromDay: r.fromDay,
            fromHour: r.fromHour,
            toDay: r.toDay,
            toHour: r.toHour,
            toRoom: r.toRoom,
            swapWithActivityId: r.swapWithActivityId,
          })
        : { conflicts: undefined, staleWarning: null, swapSubjectName: null };

    const partnerEntry =
      r.swapWithActivityId != null && ctx
        ? ctx.timetable.entries.find((e) => e.activityId === r.swapWithActivityId)
        : null;

    return {
      id: r.id,
      timetableId: r.timetableId,
      timetableName: r.timetable.name,
      projectName: r.timetable.project.name,
      requesterId: r.requesterId,
      requesterRole: (r.requesterRole === "student" ? "student" : "teacher") as
        | "teacher"
        | "student",
      requesterName: r.requesterName,
      resourceKind: (r.resourceKind === "student" ? "student" : "teacher") as
        | "teacher"
        | "student",
      resourceId: r.resourceId,
      resourceLabel: r.resourceLabel,
      activityId: r.activityId,
      subjectName: r.subjectName,
      fromDay: r.fromDay,
      fromHour: r.fromHour,
      fromRoom: r.fromRoom,
      toDay: r.toDay,
      toHour: r.toHour,
      toRoom: r.toRoom,
      swapWithActivityId: r.swapWithActivityId,
      swapSubjectName: analysis.swapSubjectName ?? partnerEntry?.subjectName ?? null,
      reason: r.reason,
      schedulerNote: r.schedulerNote,
      status: (r.status as "pending" | "approved" | "denied") ?? "pending",
      liveConflicts: analysis.conflicts,
      staleSlotWarning: analysis.staleWarning,
      resolvedAt: r.resolvedAt ? r.resolvedAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    };
  });

  // Sort pending first, then newest
  return mapped.sort((a, b) => {
    if (a.status === "pending" && b.status !== "pending") return -1;
    if (a.status !== "pending" && b.status === "pending") return 1;
    return b.createdAt.localeCompare(a.createdAt);
  });
}

export async function listChangeRequestsForRequester(
  timetableId: string,
  requesterId: string
): Promise<ChangeRequestRecord[]> {
  const rows = await db.timetableChangeRequest.findMany({
    where: {
      timetableId,
      requesterId,
    },
    orderBy: { createdAt: "desc" },
  });

  return rows.map((r) => ({
    id: r.id,
    timetableId: r.timetableId,
    requesterId: r.requesterId,
    requesterRole: (r.requesterRole === "student" ? "student" : "teacher") as
      | "teacher"
      | "student",
    requesterName: r.requesterName,
    resourceKind: (r.resourceKind === "student" ? "student" : "teacher") as
      | "teacher"
      | "student",
    resourceId: r.resourceId,
    resourceLabel: r.resourceLabel,
    activityId: r.activityId,
    subjectName: r.subjectName,
    fromDay: r.fromDay,
    fromHour: r.fromHour,
    fromRoom: r.fromRoom,
    toDay: r.toDay,
    toHour: r.toHour,
    toRoom: r.toRoom,
    swapWithActivityId: r.swapWithActivityId,
    reason: r.reason,
    schedulerNote: r.schedulerNote,
    status: (r.status as "pending" | "approved" | "denied") ?? "pending",
    resolvedAt: r.resolvedAt ? r.resolvedAt.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  }));
}

export class ChangeRequestError extends Error {
  status: number;
  constructor(message: string, status = 409) {
    super(message);
    this.status = status;
  }
}

export async function resolveChangeRequest(params: {
  requestId: string;
  schedulerId: string;
  action: "approve" | "deny";
  schedulerNote?: string;
  toRoom?: string;
}): Promise<ChangeRequestRecord | null> {
  const reqRow = await db.timetableChangeRequest.findUnique({
    where: { id: params.requestId },
    include: {
      timetable: {
        include: { project: true },
      },
    },
  });
  if (!reqRow) return null;

  if (reqRow.status !== "pending") {
    throw new ChangeRequestError(
      "This change request has already been resolved.",
      409
    );
  }

  if (reqRow.timetable.isFinalized && params.action === "approve") {
    throw new ChangeRequestError(
      "Cannot approve change requests after the timetable has been finalized.",
      403
    );
  }

  if (params.action === "approve") {
    const tt = JSON.parse(reqRow.timetable.timetable) as Timetable;
    const proj = deserializeProject(reqRow.timetable.project, tt);

    const targetEntry = tt.entries.find(
      (e) => e.activityId === reqRow.activityId
    );
    if (!targetEntry) {
      throw new ChangeRequestError(
        `Cannot approve: Activity #${reqRow.activityId} no longer exists in this timetable.`,
        409
      );
    }

    if (
      reqRow.swapWithActivityId != null &&
      !tt.entries.some((e) => e.activityId === reqRow.swapWithActivityId)
    ) {
      throw new ChangeRequestError(
        `Cannot approve: Swap target activity #${reqRow.swapWithActivityId} no longer exists in this timetable.`,
        409
      );
    }

    const effectiveToRoom =
      params.toRoom !== undefined ? params.toRoom : reqRow.toRoom;

    const { conflicts } = evaluateRequestConflicts(proj, tt.entries, {
      activityId: reqRow.activityId,
      fromDay: reqRow.fromDay,
      fromHour: reqRow.fromHour,
      toDay: reqRow.toDay,
      toHour: reqRow.toHour,
      toRoom: effectiveToRoom,
      swapWithActivityId: reqRow.swapWithActivityId,
    });

    if (conflicts.length > 0) {
      throw new ChangeRequestError(
        `Cannot approve due to ${conflicts.length} conflict(s): ${conflicts.map((c) => c.message).join("; ")}`,
        409
      );
    }

    let nextEntries = tt.entries;

    if (reqRow.swapWithActivityId != null) {
      nextEntries = applySwap(
        tt.entries,
        reqRow.activityId,
        reqRow.swapWithActivityId
      );
    } else {
      nextEntries = applyMove(
        tt.entries,
        reqRow.activityId,
        reqRow.toDay,
        reqRow.toHour
      );
      if (params.toRoom !== undefined) {
        nextEntries = nextEntries.map((e) =>
          e.activityId === reqRow.activityId
            ? { ...e, room: params.toRoom! }
            : e
        );
      } else if (reqRow.toRoom !== reqRow.fromRoom) {
        nextEntries = nextEntries.map((e) =>
          e.activityId === reqRow.activityId
            ? { ...e, room: reqRow.toRoom }
            : e
        );
      }
    }

    const updatedTt: Timetable = {
      ...tt,
      entries: nextEntries,
    };
    const serialized = JSON.stringify(updatedTt);

    await db.generatedTimetable.update({
      where: { id: reqRow.timetableId },
      data: { timetable: serialized },
      select: { id: true },
    });
    await saveTimetableSummaryMeta(
      reqRow.timetableId,
      extractTimetableCounts(updatedTt)
    ).catch(() => {});

    // Sync parent project timetable if this timetable is tentative
    if (reqRow.timetable.isTentative) {
      await db.project.update({
        where: { id: reqRow.timetable.projectId },
        data: { timetable: serialized, status: "generated" },
        select: { id: true },
      });
    }
  }

  const updated = await db.timetableChangeRequest.update({
    where: { id: params.requestId },
    data: {
      status: params.action === "approve" ? "approved" : "denied",
      schedulerNote: params.schedulerNote?.trim() || null,
      toRoom: params.toRoom !== undefined ? params.toRoom : reqRow.toRoom,
      resolvedAt: new Date(),
      resolvedById: params.schedulerId,
    },
  });

  return {
    id: updated.id,
    timetableId: updated.timetableId,
    requesterId: updated.requesterId,
    requesterRole: (updated.requesterRole === "student" ? "student" : "teacher") as
      | "teacher"
      | "student",
    requesterName: updated.requesterName,
    resourceKind: (updated.resourceKind === "student" ? "student" : "teacher") as
      | "teacher"
      | "student",
    resourceId: updated.resourceId,
    resourceLabel: updated.resourceLabel,
    activityId: updated.activityId,
    subjectName: updated.subjectName,
    fromDay: updated.fromDay,
    fromHour: updated.fromHour,
    fromRoom: updated.fromRoom,
    toDay: updated.toDay,
    toHour: updated.toHour,
    toRoom: updated.toRoom,
    swapWithActivityId: updated.swapWithActivityId,
    reason: updated.reason,
    schedulerNote: updated.schedulerNote,
    status: (updated.status as "pending" | "approved" | "denied") ?? "pending",
    resolvedAt: updated.resolvedAt ? updated.resolvedAt.toISOString() : null,
    createdAt: updated.createdAt.toISOString(),
    updatedAt: updated.updatedAt.toISOString(),
  };
}
