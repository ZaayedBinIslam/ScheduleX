import { db } from "@/lib/db";
import type { Project, Timetable } from "./types";

export interface ProjectSummaryStats {
  teachers: number;
  subjects: number;
  activities: number;
  rooms: number;
  subgroups: number;
  days: number;
  hours: number;
}

export interface ProjectSummary {
  id: string;
  name: string;
  institutionName: string;
  status: Project["status"];
  stats: ProjectSummaryStats;
  createdAt: string;
  updatedAt: string;
}

export function computeProjectSummaryMeta(data: Partial<Project>): {
  institutionName: string;
  summaryStats: ProjectSummaryStats;
} {
  let subgroups = 0;
  for (const y of data.students ?? []) {
    for (const g of y.groups ?? []) {
      subgroups += (g.subgroups ?? []).length;
    }
  }

  return {
    institutionName: data.institution?.name ?? "",
    summaryStats: {
      teachers: (data.teachers ?? []).length,
      subjects: (data.subjects ?? []).length,
      activities: (data.activities ?? []).length,
      rooms: (data.rooms ?? []).filter((r) => !r.virtual).length,
      subgroups,
      days: (data.days ?? []).length,
      hours: (data.hours ?? []).length,
    },
  };
}

export function parseMongoDate(value: unknown): string {
  if (!value) return new Date(0).toISOString();
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string") return value;
  if (typeof value === "object" && value !== null && "$date" in value) {
    const inner = (value as { $date: unknown }).$date;
    if (typeof inner === "string") return inner;
    if (typeof inner === "number") return new Date(inner).toISOString();
    if (
      typeof inner === "object" &&
      inner !== null &&
      "$numberLong" in inner
    ) {
      return new Date(
        Number((inner as { $numberLong: string }).$numberLong)
      ).toISOString();
    }
  }
  return new Date(0).toISOString();
}

export function parseSummaryStats(val: unknown): ProjectSummaryStats | null {
  let obj: unknown = val;
  if (typeof val === "string") {
    try {
      obj = JSON.parse(val);
    } catch {
      return null;
    }
  }
  if (!obj || typeof obj !== "object") return null;
  const s = obj as Record<string, unknown>;
  if (
    typeof s.teachers === "number" &&
    typeof s.subjects === "number" &&
    typeof s.activities === "number" &&
    typeof s.rooms === "number" &&
    typeof s.subgroups === "number" &&
    typeof s.days === "number" &&
    typeof s.hours === "number"
  ) {
    return {
      teachers: s.teachers,
      subjects: s.subjects,
      activities: s.activities,
      rooms: s.rooms,
      subgroups: s.subgroups,
      days: s.days,
      hours: s.hours,
    };
  }
  return null;
}

export async function saveProjectSummaryMeta(
  projectId: string,
  meta: { institutionName: string; summaryStats: ProjectSummaryStats }
): Promise<void> {
  await db.$runCommandRaw({
    update: "Project",
    updates: [
      {
        q: { _id: projectId },
        u: {
          $set: {
            institutionName: meta.institutionName,
            summaryStats: JSON.stringify({
              teachers: meta.summaryStats.teachers,
              subjects: meta.summaryStats.subjects,
              activities: meta.summaryStats.activities,
              rooms: meta.summaryStats.rooms,
              subgroups: meta.summaryStats.subgroups,
              days: meta.summaryStats.days,
              hours: meta.summaryStats.hours,
            }),
          },
        },
      },
    ],
  });
}

export async function saveTimetableSummaryMeta(
  timetableId: string,
  meta: {
    institutionName?: string;
    scheduledCount: number;
    unassignedCount: number;
  }
): Promise<void> {
  const fields: Record<string, string | number> = {
    scheduledCount: meta.scheduledCount,
    unassignedCount: meta.unassignedCount,
  };
  if (meta.institutionName !== undefined) {
    fields.institutionName = meta.institutionName;
  }
  await db.$runCommandRaw({
    update: "GeneratedTimetable",
    updates: [
      {
        q: { _id: timetableId },
        u: { $set: fields },
      },
    ],
  });
}

export function extractTimetableCounts(tt: Timetable | null | undefined): {
  scheduledCount: number;
  unassignedCount: number;
} {
  return {
    scheduledCount: tt?.entries?.length ?? 0,
    unassignedCount: tt?.unassigned?.length ?? 0,
  };
}
