export type UserRole = "admin" | "scheduler" | "teacher" | "student";

export const ALL_USER_ROLES: UserRole[] = [
  "admin",
  "scheduler",
  "teacher",
  "student",
];

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: "Admin",
  scheduler: "Scheduler",
  teacher: "Teacher",
  student: "Student",
};

export const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  admin: "Oversees platform & manages users",
  scheduler: "Inputs data, generates & publishes timetables",
  teacher: "Views schedule by initial & requests changes",
  student: "Class representative schedule & change requests",
};

/**
 * Normalize legacy or mixed-case role values stored in MongoDB.
 * - "faculty" maps to "teacher"
 * - null / undefined / empty maps to "scheduler" so pre-RBAC accounts retain
 *   access to their existing timetable projects.
 */
export function normalizeRole(raw?: string | null): UserRole {
  const cleaned = (raw ?? "").trim().toLowerCase();
  if (cleaned === "admin") return "admin";
  if (cleaned === "scheduler") return "scheduler";
  if (cleaned === "teacher" || cleaned === "faculty") return "teacher";
  if (cleaned === "student") return "student";
  return "scheduler";
}
