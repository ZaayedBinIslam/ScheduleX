import type { Project, Teacher, TimetableEntry } from "@/lib/fet/types";
import { expandStudentSet } from "@/lib/fet/resolve";

export interface Conflict {
  type: "teacher" | "student" | "room";
  withActivityId: number;
  message: string;
}

function expandedStudentIds(project: Project, ids: string[]): Set<string> {
  const out = new Set<string>();
  for (const id of ids) {
    out.add(id);
    for (const leaf of expandStudentSet(project, id)) {
      out.add(leaf);
    }
  }
  return out;
}

export function entryMatchesStudentSet(
  project: Project,
  entryStudentIds: string[],
  targetSetId: string
): boolean {
  if (entryStudentIds.includes(targetSetId)) return true;
  const targetLeaves = expandStudentSet(project, targetSetId);
  const entryLeaves = expandedStudentIds(project, entryStudentIds);
  return targetLeaves.some((leaf) => entryLeaves.has(leaf));
}

// Check whether moving/placing an entry at a given day/hour/room conflicts
// with any OTHER entry in the timetable (for the same teacher/student/room).
export function findConflicts(
  project: Project,
  entry: TimetableEntry,
  newDay: string,
  newHour: string,
  newRoom: string,
  entries: TimetableEntry[]
): Conflict[] {
  const conflicts: Conflict[] = [];
  const hourNames = project.hours.map((h) => h.name);
  const startIdx = hourNames.indexOf(newHour);
  const endIdx = startIdx + entry.duration;

  const entryStudents = expandedStudentIds(project, entry.studentIds);

  const slotsOverlap = (e: TimetableEntry): boolean => {
    const eStart = hourNames.indexOf(e.hour);
    const eEnd = eStart + e.duration;
    return e.day === newDay && eStart < endIdx && startIdx < eEnd;
  };

  for (const other of entries) {
    if (other.activityId === entry.activityId) continue;
    if (!slotsOverlap(other)) continue;

    // teacher conflict
    const sharedTeacher = other.teacherIds.some((t) =>
      entry.teacherIds.includes(t)
    );
    if (sharedTeacher) {
      conflicts.push({
        type: "teacher",
        withActivityId: other.activityId,
        message: `Teacher clash with activity #${other.activityId} (${other.subjectName})`,
      });
    }

    // hierarchical student conflict
    const otherStudents = expandedStudentIds(project, other.studentIds);
    let sharedStudent = false;
    for (const s of otherStudents) {
      if (entryStudents.has(s)) {
        sharedStudent = true;
        break;
      }
    }
    if (sharedStudent) {
      conflicts.push({
        type: "student",
        withActivityId: other.activityId,
        message: `Student clash with activity #${other.activityId} (${other.subjectName})`,
      });
    }

    // room conflict
    if (newRoom && other.room && newRoom === other.room) {
      conflicts.push({
        type: "room",
        withActivityId: other.activityId,
        message: `Room clash: ${newRoom} used by activity #${other.activityId} (${other.subjectName})`,
      });
    }
  }
  return conflicts;
}

// Build a matrix for a given resource (teacher/room/student filter).
// Returns rows=hours, cols=days, cells = entries.
export function buildMatrix(
  project: Project,
  entries: TimetableEntry[],
  filter: { kind: "teacher" | "room" | "student"; id: string } | null
) {
  const days = project.days.map((d) => d.name);
  const hours = project.hours.map((h) => h.name);

  const filtered = filter
    ? entries.filter((e) => {
        if (filter.kind === "teacher") return e.teacherIds.includes(filter.id);
        if (filter.kind === "room") return e.room === filter.id;
        if (filter.kind === "student")
          return entryMatchesStudentSet(project, e.studentIds, filter.id);
        return true;
      })
    : entries;

  const starts: TimetableEntry[][][] = hours.map(() => days.map(() => []));
  const blocked: boolean[][] = hours.map(() => days.map(() => false));
  const span: number[][] = hours.map(() => days.map(() => 1));

  for (const e of filtered) {
    const di = days.indexOf(e.day);
    const hi = hours.indexOf(e.hour);
    if (di < 0 || hi < 0) continue;
    starts[hi][di].push(e);
    const rows = Math.max(1, Math.min(e.duration, hours.length - hi));
    span[hi][di] = Math.max(span[hi][di], rows);
    for (let k = 1; k < rows; k++) blocked[hi + k][di] = true;
  }

  for (let hi = 0; hi < hours.length; hi++) {
    for (let di = 0; di < days.length; di++) {
      if (!blocked[hi][di] || starts[hi][di].length === 0) continue;
      const orphans = starts[hi][di];
      const orphanSpan = span[hi][di];
      starts[hi][di] = [];
      for (let back = hi - 1; back >= 0; back--) {
        if (!blocked[back][di] && starts[back][di].length > 0) {
          starts[back][di].push(...orphans);
          span[back][di] = Math.max(span[back][di], hi - back + orphanSpan);
          break;
        }
      }
    }
  }

  const matrix: (TimetableEntry | null)[][] = starts.map((row) =>
    row.map((list) => list[0] ?? null)
  );

  return { days, hours, matrix, starts, blocked, span, filtered };
}

const HONORIFIC_RE =
  /^(dr|prof|professor|mr|mrs|ms|miss|engr|md|mst|sir|madam)\.?$/i;

/**
 * Derive a clean uppercase initial / short code for a teacher when `teacher.code`
 * was not explicitly provided.
 */
export function deriveTeacherInitial(t: Teacher): string {
  if (t.code && t.code.trim()) {
    return t.code.trim().toUpperCase();
  }
  const source = (t.longName || t.name || "T").trim();
  const tokens = source
    .split(/[\s._-]+/)
    .map((w) => w.replace(/[^a-zA-Z0-9]/g, ""))
    .filter(Boolean);
  const meaningful = tokens.filter((w) => !HONORIFIC_RE.test(w));
  const pool = meaningful.length > 0 ? meaningful : tokens;

  if (pool.length === 0) return "TCH";
  if (pool.length === 1) {
    return pool[0].slice(0, 3).toUpperCase();
  }
  return pool
    .map((w) => w[0])
    .join("")
    .slice(0, 4)
    .toUpperCase();
}

export interface TeacherResourceItem {
  id: string;
  initial: string;
  name: string;
  label: string;
}

export function teacherResources(project: Project): TeacherResourceItem[] {
  const seen = new Map<string, number>();
  return project.teachers.map((t) => {
    const base = deriveTeacherInitial(t);
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    const initial = count === 0 ? base : `${base}${count + 1}`;
    return {
      id: t.id,
      initial,
      name: t.name,
      label: `${initial} — ${t.name}`,
    };
  });
}

export function roomResources(project: Project) {
  return project.rooms
    .filter((r) => !r.virtual)
    .map((r) => ({ id: r.name, label: r.name }));
}

export interface StudentResourceItem {
  id: string;
  label: string;
  shortName: string;
  level: "year" | "group" | "subgroup";
  yearName: string;
}

export function studentResources(project: Project): StudentResourceItem[] {
  return project.students.flatMap((y) => [
    {
      id: y.id,
      label: `${y.name} (Year)`,
      shortName: y.name,
      level: "year" as const,
      yearName: y.name,
    },
    ...y.groups.map((g) => ({
      id: g.id,
      label: `${g.name} (Class / Group)`,
      shortName: g.name,
      level: "group" as const,
      yearName: y.name,
    })),
    ...y.groups.flatMap((g) =>
      g.subgroups.map((sg) => ({
        id: sg.id,
        label: `${sg.name} (${g.name})`,
        shortName: sg.name,
        level: "subgroup" as const,
        yearName: y.name,
      }))
    ),
  ]);
}

// Distinct colors for subjects (stable hash).
const PALETTE = [
  "#0ea5e9", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6",
  "#ec4899", "#14b8a6", "#84cc16", "#f97316", "#6366f1",
  "#06b6d4", "#adfa1d", "#fb7185", "#a3e635", "#facc15",
  "#22d3ee", "#c084fc", "#fb923c",
];

export function subjectColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return PALETTE[hash % PALETTE.length];
}

// Human readable occupancy stats.
export function occupancyStats(
  project: Project,
  entries: TimetableEntry[]
) {
  const totalSlots = project.days.length * project.hours.length;
  const usedSlots = entries.reduce((acc, e) => acc + e.duration, 0);
  return {
    totalSlots,
    usedSlots,
    utilization: totalSlots ? Math.round((usedSlots / totalSlots) * 100) : 0,
  };
}

// ---------------------------------------------------------------------------
// Drag-and-drop validation: move & swap
// ---------------------------------------------------------------------------

export function checkMove(
  project: Project,
  entries: TimetableEntry[],
  entry: TimetableEntry,
  newDay: string,
  newHour: string
): Conflict[] {
  const others = entries.filter((e) => e.activityId !== entry.activityId);
  return findConflicts(project, entry, newDay, newHour, entry.room, others);
}

export function checkSwap(
  project: Project,
  entries: TimetableEntry[],
  a: TimetableEntry,
  b: TimetableEntry
): Conflict[] {
  const others = entries.filter(
    (e) => e.activityId !== a.activityId && e.activityId !== b.activityId
  );
  const aMoved: TimetableEntry = { ...a, day: b.day, hour: b.hour };
  const bMoved: TimetableEntry = { ...b, day: a.day, hour: a.hour };
  const newEntries = [...others, aMoved, bMoved];
  const ca = findConflicts(project, aMoved, aMoved.day, aMoved.hour, aMoved.room, newEntries);
  const cb = findConflicts(project, bMoved, bMoved.day, bMoved.hour, bMoved.room, newEntries);
  return [...ca, ...cb];
}

export function applyMove(
  entries: TimetableEntry[],
  activityId: number,
  newDay: string,
  newHour: string
): TimetableEntry[] {
  return entries.map((e) =>
    e.activityId === activityId ? { ...e, day: newDay, hour: newHour } : e
  );
}

export function applySwap(
  entries: TimetableEntry[],
  aId: number,
  bId: number
): TimetableEntry[] {
  const a = entries.find((e) => e.activityId === aId);
  const b = entries.find((e) => e.activityId === bId);
  if (!a || !b) return entries;
  return entries.map((e) => {
    if (e.activityId === aId) return { ...e, day: b.day, hour: b.hour };
    if (e.activityId === bId) return { ...e, day: a.day, hour: a.hour };
    return e;
  });
}
