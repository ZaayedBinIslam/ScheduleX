import type { Project, Teacher, TimetableEntry } from "@/lib/fet/types";
import {
  expandStudentSet,
  roomName,
  studentSetName,
  teacherName,
} from "@/lib/fet/resolve";

export interface Conflict {
  type: "teacher" | "student" | "room" | "constraint" | "bounds";
  withActivityId?: number;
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

function setsIntersect(a: Set<string>, b: Set<string>): boolean {
  for (const x of a) {
    if (b.has(x)) return true;
  }
  return false;
}

export function entryMatchesStudentSet(
  project: Project,
  entryStudentIds: string[],
  targetSetId: string
): boolean {
  if (entryStudentIds.includes(targetSetId)) return true;
  const targetLeaves = expandedStudentIds(project, [targetSetId]);
  const entryLeaves = expandedStudentIds(project, entryStudentIds);
  return setsIntersect(targetLeaves, entryLeaves);
}

// Check whether moving/placing an entry at a given day/hour/room conflicts
// with any OTHER entry in the timetable OR with active time/space constraints.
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

  if (startIdx < 0 || endIdx > hourNames.length) {
    return [
      {
        type: "bounds",
        message: `Class #${entry.activityId} (${entry.subjectName || "Activity"}, ${entry.duration}h) does not fit starting at ${newDay} ${newHour}`,
      },
    ];
  }

  const occupiedHours = hourNames.slice(startIdx, endIdx);
  const occupiedHourSet = new Set(occupiedHours);
  const entryStudents = expandedStudentIds(project, entry.studentIds);

  const slotsOverlap = (e: TimetableEntry): boolean => {
    const eStart = hourNames.indexOf(e.hour);
    const eEnd = eStart + e.duration;
    return e.day === newDay && eStart >= 0 && eStart < endIdx && startIdx < eEnd;
  };

  for (const other of entries) {
    if (other.activityId === entry.activityId) continue;
    if (!slotsOverlap(other)) continue;

    // Teacher conflict
    const sharedTeacherIds = other.teacherIds.filter((t) =>
      entry.teacherIds.includes(t)
    );
    if (sharedTeacherIds.length > 0) {
      const names = sharedTeacherIds.map((id) => teacherName(project, id)).join(", ");
      conflicts.push({
        type: "teacher",
        withActivityId: other.activityId,
        message: `Teacher clash (${names}) with #${other.activityId} (${other.subjectName || "Class"})`,
      });
    }

    // Hierarchical student conflict (Year / Group / Subgroup)
    const otherStudents = expandedStudentIds(project, other.studentIds);
    if (setsIntersect(otherStudents, entryStudents)) {
      const otherLabel = other.studentNames.length
        ? ` — ${other.studentNames.join(", ")}`
        : "";
      conflicts.push({
        type: "student",
        withActivityId: other.activityId,
        message: `Student clash with #${other.activityId} (${other.subjectName || "Class"}${otherLabel})`,
      });
    }

    // Room conflict
    if (newRoom && other.room && newRoom === other.room) {
      conflicts.push({
        type: "room",
        withActivityId: other.activityId,
        message: `Room clash: ${newRoom} is used by #${other.activityId} (${other.subjectName || "Class"})`,
      });
    }
  }

  // Active Time Constraints (BreakTimes, TeacherNotAvailable, StudentsSetNotAvailable, Preferred slots)
  for (const c of project.timeConstraints ?? []) {
    if (!c.active) continue;

    if (c.type === "BreakTimes" && c.breakTimes?.length) {
      for (const slot of c.breakTimes) {
        if (slot.day === newDay && occupiedHourSet.has(slot.hour)) {
          conflicts.push({
            type: "constraint",
            message: `Break period blocked at ${newDay} ${slot.hour}`,
          });
        }
      }
      continue;
    }

    if (
      c.type === "TeacherNotAvailable" &&
      c.teacherId &&
      entry.teacherIds.includes(c.teacherId) &&
      c.notAvailableTimes?.length
    ) {
      const tName = teacherName(project, c.teacherId);
      for (const slot of c.notAvailableTimes) {
        if (slot.day === newDay && occupiedHourSet.has(slot.hour)) {
          conflicts.push({
            type: "constraint",
            message: `Teacher ${tName} is not available at ${newDay} ${slot.hour}`,
          });
        }
      }
      continue;
    }

    if (
      c.type === "StudentsSetNotAvailable" &&
      c.studentsSetId &&
      c.notAvailableTimes?.length
    ) {
      const cStudents = expandedStudentIds(project, [c.studentsSetId]);
      if (setsIntersect(cStudents, entryStudents)) {
        const sName = studentSetName(project, c.studentsSetId);
        for (const slot of c.notAvailableTimes) {
          if (slot.day === newDay && occupiedHourSet.has(slot.hour)) {
            conflicts.push({
              type: "constraint",
              message: `Students (${sName}) are not available at ${newDay} ${slot.hour}`,
            });
          }
        }
      }
      continue;
    }

    if (
      c.type === "ActivityPreferredStartingTime" &&
      c.activityIds?.includes(entry.activityId) &&
      c.preferredStartingTime
    ) {
      if (
        c.preferredStartingTime.day !== newDay ||
        c.preferredStartingTime.hour !== newHour
      ) {
        conflicts.push({
          type: "constraint",
          message: `Activity #${entry.activityId} is pinned to ${c.preferredStartingTime.day} ${c.preferredStartingTime.hour}`,
        });
      }
      continue;
    }

    if (
      c.type === "ActivityPreferredTimeSlots" &&
      c.activityIds?.includes(entry.activityId) &&
      c.preferredTimes?.length
    ) {
      for (const h of occupiedHours) {
        const ok = c.preferredTimes.some(
          (s) => s.day === newDay && s.hour === h
        );
        if (!ok) {
          conflicts.push({
            type: "constraint",
            message: `${newDay} ${h} is not in preferred time slots for #${entry.activityId}`,
          });
        }
      }
      continue;
    }

    if (
      c.type === "ActivitiesPreferredTimeSlots" &&
      c.preferredTimes?.length
    ) {
      const matchesTeacher =
        !c.teacherId || entry.teacherIds.includes(c.teacherId);
      const matchesSubject =
        !c.subjectId || entry.subjectId === c.subjectId;
      const matchesTag =
        !c.activityTagId || entry.activityTagIds.includes(c.activityTagId);
      const matchesStudent =
        !c.studentsSetId ||
        setsIntersect(
          expandedStudentIds(project, [c.studentsSetId]),
          entryStudents
        );

      if (matchesTeacher && matchesSubject && matchesTag && matchesStudent) {
        for (const h of occupiedHours) {
          const ok = c.preferredTimes.some(
            (s) => s.day === newDay && s.hour === h
          );
          if (!ok) {
            conflicts.push({
              type: "constraint",
              message: `${newDay} ${h} violates preferred time slots constraint`,
            });
          }
        }
      }
    }
  }

  // Active Space Constraints (RoomNotAvailable)
  if (newRoom) {
    for (const sc of project.spaceConstraints ?? []) {
      if (!sc.active || sc.type !== "RoomNotAvailable" || !sc.roomId) continue;
      const targetRoomName = roomName(project, sc.roomId);
      if (targetRoomName !== newRoom && sc.roomId !== newRoom) continue;
      for (const slot of sc.notAvailableTimes ?? []) {
        if (slot.day === newDay && occupiedHourSet.has(slot.hour)) {
          conflicts.push({
            type: "room",
            message: `Room ${newRoom} is not available at ${newDay} ${slot.hour}`,
          });
        }
      }
    }
  }

  // Deduplicate identical messages
  const seen = new Set<string>();
  return conflicts.filter((c) => {
    const key = `${c.type}::${c.message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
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
  const combined = [...ca, ...cb];
  const seen = new Set<string>();
  return combined.filter((c) => {
    const key = `${c.type}::${c.message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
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
