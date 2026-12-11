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
  timetable: Timetable;
  project: Project;
  pendingRequestsCount: number;
  createdAt: string;
  updatedAt: string;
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
  timetable: Timetable;
}) {
  const existingCount = await db.generatedTimetable.count({
    where: { projectId: params.projectId },
  });
  const label = `${params.projectName || "Untitled Project"} — Run #${existingCount + 1}`;
  return db.generatedTimetable.create({
    data: {
      projectId: params.projectId,
      userId: params.userId,
      name: label,
      engine: params.timetable.engine,
      timetable: JSON.stringify(params.timetable),
      isTentative: false,
    },
  });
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
  const tentative = await db.generatedTimetable.findFirst({
    where: { projectId: params.projectId, isTentative: true },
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
    return;
  }

  const latest = await db.generatedTimetable.findFirst({
    where: { projectId: params.projectId },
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
 */
export async function ensureBackfilledTimetables(userId: string) {
  const projectsWithTt = await db.project.findMany({
    where: {
      userId,
      NOT: { timetable: null },
    },
    include: {
      _count: { select: { generatedTimetables: true } },
    },
  });

  for (const p of projectsWithTt) {
    if (p.timetable && p._count.generatedTimetables === 0) {
      let parsed: Timetable | null = null;
      try {
        parsed = JSON.parse(p.timetable) as Timetable;
      } catch {
        parsed = null;
      }
      if (parsed && parsed.entries?.length > 0) {
        await db.generatedTimetable.create({
          data: {
            projectId: p.id,
            userId,
            name: `${p.name || "Untitled"} — Run #1`,
            engine: parsed.engine ?? "fallback",
            timetable: p.timetable,
            isTentative: false,
          },
        });
      }
    }
  }
}

export async function listGeneratedTimetables(
  userId: string
): Promise<GeneratedTimetableSummary[]> {
  await ensureBackfilledTimetables(userId);

  const rows = await db.generatedTimetable.findMany({
    where: {
      OR: [{ userId }, { isTentative: true }],
    },
    include: {
      project: true,
      _count: {
        select: {
          changeRequests: { where: { status: "pending" } },
        },
      },
    },
    orderBy: [{ isTentative: "desc" }, { createdAt: "desc" }],
  });

  return rows.map((row) => {
    const tt = JSON.parse(row.timetable) as Timetable;
    const proj = deserializeProject(row.project, tt);
    return {
      id: row.id,
      projectId: row.projectId,
      projectName: proj.name,
      institutionName: proj.institution.name,
      name: row.name,
      engine: (row.engine === "fet" ? "fet" : "fallback") as "fet" | "fallback",
      isTentative: row.isTentative,
      isFinalized: Boolean(row.isFinalized),
      finalizedAt: row.finalizedAt ? row.finalizedAt.toISOString() : null,
      timetable: tt,
      project: proj,
      pendingRequestsCount: row._count.changeRequests,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  });
}

export async function setTentativeTimetable(
  id: string,
  isTentative: boolean
): Promise<GeneratedTimetableSummary | null> {
  const target = await db.generatedTimetable.findUnique({
    where: { id },
    include: { project: true },
  });
  if (!target) return null;

  if (isTentative) {
    await db.generatedTimetable.updateMany({
      where: { isTentative: true, NOT: { id } },
      data: { isTentative: false, isFinalized: false, finalizedAt: null },
    });
  }

  const updated = await db.generatedTimetable.update({
    where: { id },
    data: {
      isTentative,
      isFinalized: false,
      finalizedAt: null,
    },
    include: {
      project: true,
      _count: {
        select: {
          changeRequests: { where: { status: "pending" } },
        },
      },
    },
  });

  // Sync the parent Project's active timetable when publishing as tentative
  if (isTentative) {
    await db.project.update({
      where: { id: updated.projectId },
      data: {
        timetable: updated.timetable,
        status: "generated",
      },
    });
  }

  const tt = JSON.parse(updated.timetable) as Timetable;
  const proj = deserializeProject(updated.project, tt);
  return {
    id: updated.id,
    projectId: updated.projectId,
    projectName: proj.name,
    institutionName: proj.institution.name,
    name: updated.name,
    engine: (updated.engine === "fet" ? "fet" : "fallback") as "fet" | "fallback",
    isTentative: updated.isTentative,
    isFinalized: Boolean(updated.isFinalized),
    finalizedAt: updated.finalizedAt ? updated.finalizedAt.toISOString() : null,
    timetable: tt,
    project: proj,
    pendingRequestsCount: updated._count.changeRequests,
    createdAt: updated.createdAt.toISOString(),
    updatedAt: updated.updatedAt.toISOString(),
  };
}

export async function finalizeTimetable(
  id: string,
  schedulerId: string
): Promise<GeneratedTimetableSummary | null> {
  const target = await db.generatedTimetable.findUnique({
    where: { id },
    include: { project: true },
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

  const updated = await db.generatedTimetable.update({
    where: { id },
    data: {
      isTentative: true,
      isFinalized: true,
      finalizedAt: now,
    },
    include: {
      project: true,
      _count: {
        select: {
          changeRequests: { where: { status: "pending" } },
        },
      },
    },
  });

  await db.project.update({
    where: { id: updated.projectId },
    data: {
      timetable: updated.timetable,
      status: "generated",
    },
  });

  const tt = JSON.parse(updated.timetable) as Timetable;
  const proj = deserializeProject(updated.project, tt);
  return {
    id: updated.id,
    projectId: updated.projectId,
    projectName: proj.name,
    institutionName: proj.institution.name,
    name: updated.name,
    engine: (updated.engine === "fet" ? "fet" : "fallback") as "fet" | "fallback",
    isTentative: updated.isTentative,
    isFinalized: Boolean(updated.isFinalized),
    finalizedAt: updated.finalizedAt ? updated.finalizedAt.toISOString() : null,
    timetable: tt,
    project: proj,
    pendingRequestsCount: updated._count.changeRequests,
    createdAt: updated.createdAt.toISOString(),
    updatedAt: updated.updatedAt.toISOString(),
  };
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
    include: {
      timetable: {
        include: { project: true },
      },
    },
    orderBy: [{ createdAt: "desc" }],
  });

  // Cache parsed timetable/project per timetableId
  const cache = new Map<string, { project: Project; timetable: Timetable }>();

  const mapped = rows.map((r) => {
    let ctx = cache.get(r.timetableId);
    if (!ctx) {
      const tt = JSON.parse(r.timetable.timetable) as Timetable;
      const proj = deserializeProject(r.timetable.project, tt);
      ctx = { project: proj, timetable: tt };
      cache.set(r.timetableId, ctx);
    }

    const analysis =
      r.status === "pending"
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
      r.swapWithActivityId != null
        ? ctx.timetable.entries.find((e) => e.activityId === r.swapWithActivityId)
        : null;

    return {
      id: r.id,
      timetableId: r.timetableId,
      timetableName: r.timetable.name,
      projectName: ctx.project.name,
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

  if (reqRow.timetable.isFinalized && params.action === "approve") {
    throw new Error(
      "Cannot approve change requests after the timetable has been finalized."
    );
  }

  if (params.action === "approve") {
    const tt = JSON.parse(reqRow.timetable.timetable) as Timetable;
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
    });

    // Sync parent project timetable if this timetable is tentative
    if (reqRow.timetable.isTentative) {
      await db.project.update({
        where: { id: reqRow.timetable.projectId },
        data: { timetable: serialized, status: "generated" },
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
