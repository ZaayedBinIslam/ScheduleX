"use client";

import { useEffect, useMemo, useState } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCenter,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  cancelChangeRequest,
  createChangeRequest,
  fetchChangeRequests,
  fetchTentativeTimetable,
  type ScheduleChangeRequest,
  type TentativeTimetableBundle,
} from "@/lib/api";
import type { Project, TimetableEntry } from "@/lib/fet/types";
import {
  buildMatrix,
  checkMove,
  checkSwap,
  studentResources,
  subjectColor,
  teacherResources,
  type Conflict,
} from "@/lib/fet/timetable-utils";
import { PdfDownloadMenu } from "@/components/timetable/PdfDownloadMenu";
import { toast } from "@/hooks/use-toast";
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Clock,
  GraduationCap,
  Loader2,
  Move,
  RefreshCw,
  Send,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

const ROW_HEIGHT = 72;
const CELL_PADDING = 8;

interface ProposedChange {
  entry: TimetableEntry;
  toDay: string;
  toHour: string;
  swapTarget: TimetableEntry | null;
  conflicts: Conflict[];
}

export function PortalTimetableView({
  role,
}: {
  role: "teacher" | "student";
}) {
  const isTeacher = role === "teacher";
  const storageKey = isTeacher
    ? "schedulex_portal_teacher_id"
    : "schedulex_portal_student_id";

  const [bundle, setBundle] = useState<TentativeTimetableBundle | null>(null);
  const [requests, setRequests] = useState<ScheduleChangeRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string>("");

  // Proposal dialog state
  const [proposal, setProposal] = useState<ProposedChange | null>(null);
  const [manualEntry, setManualEntry] = useState<TimetableEntry | null>(null);
  const [manualDay, setManualDay] = useState("");
  const [manualHour, setManualHour] = useState("");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [tent, reqs] = await Promise.all([
        fetchTentativeTimetable(),
        fetchChangeRequests(),
      ]);
      setBundle(tent);
      setRequests(reqs);
    } catch (e) {
      toast({
        title: "Could not load tentative timetable",
        description: (e as Error).message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) setSelectedId(saved);
    } catch {
      /* ignore */
    }
  }, [storageKey]);

  const project = bundle?.project ?? null;
  const entries = bundle?.timetable.entries ?? [];

  const teacherList = useMemo(
    () => (project ? teacherResources(project) : []),
    [project]
  );
  const studentList = useMemo(() => {
    if (!project) return [];
    const all = studentResources(project);
    // Prefer Groups and Subgroups first for class representatives, keeping Year options available
    const groupsAndSubs = all.filter((s) => s.level !== "year");
    return groupsAndSubs.length > 0 ? [...groupsAndSubs, ...all.filter((s) => s.level === "year")] : all;
  }, [project]);

  const activeResourceId = useMemo(() => {
    const list = isTeacher ? teacherList : studentList;
    if (selectedId && list.some((item) => item.id === selectedId)) {
      return selectedId;
    }
    return list[0]?.id ?? "";
  }, [isTeacher, teacherList, studentList, selectedId]);

  const handleSelectResource = (id: string) => {
    setSelectedId(id);
    try {
      localStorage.setItem(storageKey, id);
    } catch {
      /* ignore */
    }
  };

  const activeResourceLabel = useMemo(() => {
    if (isTeacher) {
      return (
        teacherList.find((t) => t.id === activeResourceId)?.label ?? ""
      );
    }
    return studentList.find((s) => s.id === activeResourceId)?.label ?? "";
  }, [isTeacher, teacherList, studentList, activeResourceId]);

  const matrix = useMemo(() => {
    if (!project || !activeResourceId) return null;
    return buildMatrix(project, entries, {
      kind: isTeacher ? "teacher" : "student",
      id: activeResourceId,
    });
  }, [project, entries, isTeacher, activeResourceId]);

  const pendingActivityIds = useMemo(() => {
    const set = new Set<number>();
    for (const r of requests) {
      if (r.status === "pending") set.add(r.activityId);
    }
    return set;
  }, [requests]);

  const openProposal = (
    entry: TimetableEntry,
    targetDay: string,
    targetHour: string
  ) => {
    if (!project) return;
    if (entry.day === targetDay && entry.hour === targetHour) return;

    const hourNames = project.hours.map((h) => h.name);
    const targetIdx = hourNames.indexOf(targetHour);
    if (targetIdx < 0 || targetIdx + entry.duration > hourNames.length) {
      toast({
        title: "Period exceeds end of day",
        description: `This ${entry.duration}h class does not fit starting at ${targetHour}.`,
        variant: "destructive",
      });
      return;
    }

    // Check if another visible class in the current schedule sits at targetDay/targetHour
    const visibleEntries = matrix?.filtered ?? [];
    const swapTarget =
      visibleEntries.find(
        (e) =>
          e.activityId !== entry.activityId &&
          e.day === targetDay &&
          e.hour === targetHour
      ) ?? null;

    const conflicts = swapTarget
      ? checkSwap(project, entries, entry, swapTarget)
      : checkMove(project, entries, entry, targetDay, targetHour);

    setReason("");
    setProposal({
      entry,
      toDay: targetDay,
      toHour: targetHour,
      swapTarget,
      conflicts,
    });
  };

  const handleSubmitProposal = async () => {
    if (!proposal || !bundle || !activeResourceId) return;
    setSubmitting(true);
    try {
      const created = await createChangeRequest({
        timetableId: bundle.timetableId,
        resourceKind: isTeacher ? "teacher" : "student",
        resourceId: activeResourceId,
        resourceLabel: activeResourceLabel || activeResourceId,
        activityId: proposal.entry.activityId,
        toDay: proposal.toDay,
        toHour: proposal.toHour,
        toRoom: proposal.entry.room,
        swapWithActivityId: proposal.swapTarget?.activityId ?? null,
        reason: reason.trim() || undefined,
      });
      setRequests((prev) => [created, ...prev]);
      setProposal(null);
      setReason("");
      toast({
        title: "Change request sent to Scheduler",
        description: `Requested moving ${proposal.entry.subjectName} to ${proposal.toDay} ${proposal.toHour}.`,
      });
    } catch (e) {
      toast({
        title: "Could not submit request",
        description: (e as Error).message,
        variant: "destructive",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelRequest = async (id: string) => {
    try {
      await cancelChangeRequest(id);
      setRequests((prev) => prev.filter((r) => r.id !== id));
      toast({
        title: "Request cancelled",
        description: "Your pending schedule change request was withdrawn.",
      });
    } catch (e) {
      toast({
        title: "Could not cancel request",
        description: (e as Error).message,
        variant: "destructive",
      });
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-muted-foreground">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="text-sm">Loading Tentative Timetable…</p>
      </div>
    );
  }

  if (!bundle || !project) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-20 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <CalendarClock className="h-7 w-7" />
        </div>
        <h1 className="mt-4 text-2xl font-bold tracking-tight">
          No Tentative Timetable Published Yet
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          The academic Scheduler has not yet assigned a Tentative Timetable.
          Once a timetable is marked tentative, you will be able to view your
          schedule, download PDFs, and drag class periods to request changes.
        </p>
        <Button onClick={loadData} variant="outline" className="mt-6 gap-1.5">
          <RefreshCw className="h-4 w-4" />
          Check Again
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 space-y-6">
      {/* Hero Banner */}
      <section
        className={cn(
          "relative overflow-hidden rounded-2xl border border-border p-6 sm:p-8",
          isTeacher
            ? "bg-gradient-to-br from-emerald-500/10 via-background to-background"
            : "bg-gradient-to-br from-sky-500/10 via-background to-background"
        )}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold",
                  isTeacher
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                    : "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300"
                )}
              >
                {isTeacher ? (
                  <Users className="h-3.5 w-3.5" />
                ) : (
                  <GraduationCap className="h-3.5 w-3.5" />
                )}
                {isTeacher
                  ? "Teacher Timetable Portal"
                  : "Student Class Representative Portal"}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                Tentative Timetable · {bundle.timetableName}
              </span>
            </div>

            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
              {project.institution.name || project.name}
            </h1>
            <p className="max-w-2xl text-sm text-muted-foreground">
              {isTeacher
                ? "Select your Teacher Initial below to view your tentative classes. Drag any class period onto another period (or click a class card) to request a schedule change."
                : "Select your Class / Section below to view your tentative timetable. Drag any class period onto another period (or click a class card) to request a change on behalf of your class."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <PdfDownloadMenu
              project={project}
              timetable={bundle.timetable}
              isTentative
              timetableLabel={bundle.timetableName}
              currentView={
                activeResourceId
                  ? {
                      kind: isTeacher ? "teacher" : "student",
                      id: activeResourceId,
                      label: activeResourceLabel,
                    }
                  : null
              }
            />
            <Button
              variant="outline"
              size="sm"
              onClick={loadData}
              className="gap-1.5"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </Button>
          </div>
        </div>
      </section>

      {/* Initial / Section Picker */}
      <section className="rounded-xl border border-border bg-card p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold">
              {isTeacher
                ? "Select Your Teacher Initial"
                : "Select Your Class / Section"}
            </h2>
            <p className="text-xs text-muted-foreground">
              {isTeacher
                ? "Click your initial badge or choose from the dropdown"
                : "Click your section/group badge or choose from the dropdown"}
            </p>
          </div>

          <Select
            value={activeResourceId}
            onValueChange={handleSelectResource}
          >
            <SelectTrigger className="h-9 w-64">
              <SelectValue placeholder="Choose…" />
            </SelectTrigger>
            <SelectContent>
              {isTeacher
                ? teacherList.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.label}
                    </SelectItem>
                  ))
                : studentList.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.label}
                    </SelectItem>
                  ))}
            </SelectContent>
          </Select>
        </div>

        {/* Quick Pills */}
        <div className="flex flex-wrap gap-1.5 pt-1">
          {isTeacher
            ? teacherList.map((t) => {
                const active = t.id === activeResourceId;
                return (
                  <button
                    key={t.id}
                    onClick={() => handleSelectResource(t.id)}
                    title={t.label}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-all",
                      active
                        ? "border-emerald-500 bg-emerald-600 text-white shadow-sm"
                        : "border-border bg-background text-foreground hover:bg-accent"
                    )}
                  >
                    <span className="font-mono font-bold">{t.initial}</span>
                    <span
                      className={cn(
                        "text-[11px] font-normal",
                        active ? "text-emerald-100" : "text-muted-foreground"
                      )}
                    >
                      {t.name}
                    </span>
                  </button>
                );
              })
            : studentList.slice(0, 18).map((s) => {
                const active = s.id === activeResourceId;
                return (
                  <button
                    key={s.id}
                    onClick={() => handleSelectResource(s.id)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-all",
                      active
                        ? "border-sky-500 bg-sky-600 text-white shadow-sm"
                        : "border-border bg-background text-foreground hover:bg-accent"
                    )}
                  >
                    <BookOpen className="h-3 w-3 opacity-80" />
                    <span>{s.shortName}</span>
                    <span
                      className={cn(
                        "text-[10px] font-normal uppercase",
                        active ? "text-sky-100" : "text-muted-foreground"
                      )}
                    >
                      {s.level}
                    </span>
                  </button>
                );
              })}
        </div>
      </section>

      {/* Drag-and-Drop Timetable Matrix */}
      {matrix && activeResourceId ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground px-1">
            <div className="flex items-center gap-2">
              <Move className="h-3.5 w-3.5 text-primary" />
              <span>
                Showing <strong>{matrix.filtered.length}</strong> scheduled
                class(es) for <strong>{activeResourceLabel}</strong>. Drag any
                class to another period to request a change.
              </span>
            </div>
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-sm border border-emerald-500 bg-emerald-500/25" />
                Conflict-free slot
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-sm border border-amber-500 bg-amber-500/25" />
                Has clash (still requestable)
              </span>
            </div>
          </div>

          <PortalDraggableMatrix
            matrix={matrix}
            project={project}
            allEntries={entries}
            pendingActivityIds={pendingActivityIds}
            onProposeMove={openProposal}
            onClickEntry={(entry) => {
              setManualEntry(entry);
              setManualDay(entry.day);
              setManualHour(entry.hour);
            }}
          />
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-border bg-card p-12 text-center text-sm text-muted-foreground">
          Select a {isTeacher ? "teacher initial" : "class / section"} above to
          view its timetable.
        </div>
      )}

      {/* My Change Requests History */}
      <section className="rounded-xl border border-border bg-card p-5 shadow-sm">
        <div className="flex items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-semibold">My Change Requests</h2>
            <p className="text-xs text-muted-foreground">
              Track requests you submitted to the Scheduler. Approved changes
              appear automatically in the timetable grid above.
            </p>
          </div>
          <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold">
            {requests.length} total
          </span>
        </div>

        {requests.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border py-8 text-center text-xs text-muted-foreground">
            You haven&apos;t submitted any change requests yet. Drag any class
            card above onto a new time slot to create one.
          </div>
        ) : (
          <div className="space-y-2.5">
            {requests.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-background p-3.5 text-sm"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{r.subjectName}</span>
                    <span className="text-xs text-muted-foreground">
                      (#{r.activityId} · {r.resourceLabel})
                    </span>
                    <RequestStatusPill status={r.status} />
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">
                      {r.fromDay} {r.fromHour}
                    </span>
                    {r.swapWithActivityId != null ? (
                      <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                        <ArrowLeftRight className="h-3 w-3" />
                        Swap with #{r.swapWithActivityId}
                      </span>
                    ) : (
                      <ArrowRight className="h-3 w-3" />
                    )}
                    <span className="font-semibold text-primary">
                      {r.toDay} {r.toHour}
                    </span>
                    <span>· {new Date(r.createdAt).toLocaleString()}</span>
                  </div>
                  {r.reason && (
                    <div className="text-xs text-muted-foreground">
                      Note: &ldquo;{r.reason}&rdquo;
                    </div>
                  )}
                  {r.schedulerNote && (
                    <div className="text-xs font-medium text-foreground">
                      Scheduler note: &ldquo;{r.schedulerNote}&rdquo;
                    </div>
                  )}
                </div>

                {r.status === "pending" && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleCancelRequest(r.id)}
                    className="h-8 gap-1 text-xs text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Withdraw
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Drag Proposal Confirmation Dialog */}
      {proposal && (
        <Dialog
          open={Boolean(proposal)}
          onOpenChange={(o) => !o && setProposal(null)}
        >
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Send className="h-4 w-4 text-primary" />
                Request Schedule Change
              </DialogTitle>
            </DialogHeader>

            <div className="space-y-4">
              <div className="rounded-lg border border-border bg-muted/30 p-3 text-sm">
                <div className="font-semibold">
                  {proposal.entry.subjectName || "Class"} (#
                  {proposal.entry.activityId})
                </div>
                <div className="mt-0.5 text-xs text-muted-foreground">
                  {proposal.entry.teacherNames.join(", ")} ·{" "}
                  {proposal.entry.studentNames.join(", ")}
                  {proposal.entry.room ? ` · Room ${proposal.entry.room}` : ""}
                </div>
              </div>

              <div className="flex items-center gap-3 rounded-lg border border-border bg-card p-3 text-sm">
                <div className="flex-1 rounded-md bg-muted/50 p-2.5">
                  <div className="text-[10px] uppercase text-muted-foreground">
                    Current Slot
                  </div>
                  <div className="font-semibold">
                    {proposal.entry.day} · {proposal.entry.hour}
                  </div>
                </div>
                {proposal.swapTarget ? (
                  <ArrowLeftRight className="h-4 w-4 shrink-0 text-amber-500" />
                ) : (
                  <ArrowRight className="h-4 w-4 shrink-0 text-primary" />
                )}
                <div className="flex-1 rounded-md border border-primary/40 bg-primary/5 p-2.5">
                  <div className="text-[10px] uppercase text-primary">
                    {proposal.swapTarget ? "Swap With Slot" : "Requested Slot"}
                  </div>
                  <div className="font-semibold">
                    {proposal.toDay} · {proposal.toHour}
                  </div>
                  {proposal.swapTarget && (
                    <div className="text-[11px] text-muted-foreground">
                      {proposal.swapTarget.subjectName} (#
                      {proposal.swapTarget.activityId})
                    </div>
                  )}
                </div>
              </div>

              {proposal.conflicts.length === 0 ? (
                <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>
                    Conflict-free slot! No teacher, room, or student section
                    clashes detected.
                  </span>
                </div>
              ) : (
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    {proposal.conflicts.length} potential conflict(s) at this
                    slot:
                  </div>
                  <ul className="mt-1 space-y-0.5 pl-4">
                    {proposal.conflicts.map((c, idx) => (
                      <li key={idx}>• {c.message}</li>
                    ))}
                  </ul>
                  <p className="mt-1.5 text-[11px] opacity-85">
                    You can still submit this request — the Scheduler will see
                    these details and may reassign a room or adjust slots.
                  </p>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">
                  Reason / Note for Scheduler (optional)
                </label>
                <Textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. Lab session conflict or preferred morning slot…"
                  rows={2}
                  className="text-sm"
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => setProposal(null)}
                disabled={submitting}
              >
                Cancel
              </Button>
              <Button
                onClick={handleSubmitProposal}
                disabled={submitting}
                className="gap-1.5"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                Submit Change Request
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Click-to-Request Fallback Dialog */}
      {manualEntry && (
        <Dialog
          open={Boolean(manualEntry)}
          onOpenChange={(o) => !o && setManualEntry(null)}
        >
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>
                Choose Target Period — {manualEntry.subjectName}
              </DialogTitle>
            </DialogHeader>
            <div className="grid gap-3 sm:grid-cols-2 py-2">
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">
                  Target Day
                </label>
                <Select value={manualDay} onValueChange={setManualDay}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {project.days.map((d) => (
                      <SelectItem key={d.name} value={d.name}>
                        {d.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">
                  Target Period
                </label>
                <Select value={manualHour} onValueChange={setManualHour}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {project.hours.map((h, idx) => (
                      <SelectItem
                        key={h.name}
                        value={h.name}
                        disabled={
                          idx + manualEntry.duration > project.hours.length
                        }
                      >
                        {h.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setManualEntry(null)}>
                Cancel
              </Button>
              <Button
                disabled={
                  manualDay === manualEntry.day &&
                  manualHour === manualEntry.hour
                }
                onClick={() => {
                  const target = manualEntry;
                  setManualEntry(null);
                  openProposal(target, manualDay, manualHour);
                }}
              >
                Continue
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

function PortalDraggableMatrix({
  matrix,
  project,
  allEntries,
  pendingActivityIds,
  onProposeMove,
  onClickEntry,
}: {
  matrix: ReturnType<typeof buildMatrix>;
  project: Project;
  allEntries: TimetableEntry[];
  pendingActivityIds: Set<number>;
  onProposeMove: (entry: TimetableEntry, day: string, hour: string) => void;
  onClickEntry: (entry: TimetableEntry) => void;
}) {
  const { days, hours, starts, blocked, span, filtered } = matrix;
  const [activeId, setActiveId] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } })
  );

  const activeEntry = activeId
    ? filtered.find((e) => String(e.activityId) === activeId) ?? null
    : null;

  const slotStatus = useMemo(() => {
    if (!activeEntry) return null;
    const map = new Map<string, "free" | "clash">();
    for (const d of days) {
      for (let hi = 0; hi < hours.length; hi++) {
        if (hi + activeEntry.duration > hours.length) continue;
        const h = hours[hi];
        if (activeEntry.day === d && activeEntry.hour === h) continue;

        const swapTarget = filtered.find(
          (e) =>
            e.activityId !== activeEntry.activityId &&
            e.day === d &&
            e.hour === h
        );
        const conflicts = swapTarget
          ? checkSwap(project, allEntries, activeEntry, swapTarget)
          : checkMove(project, allEntries, activeEntry, d, h);
        map.set(`${d}::${h}`, conflicts.length === 0 ? "free" : "clash");
      }
    }
    return map;
  }, [activeEntry, days, hours, filtered, allEntries, project]);

  const handleDragStart = (e: DragStartEvent) => {
    setActiveId(String(e.active.id));
  };

  const handleDragEnd = (e: DragEndEvent) => {
    const dragged = activeEntry;
    setActiveId(null);
    if (!dragged || !e.over) return;
    const parts = String(e.over.id).split("::");
    if (parts.length !== 3 || parts[0] !== "drop") return;
    const [, day, hour] = parts;
    onProposeMove(dragged, day, hour);
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setActiveId(null)}
    >
      <div className="overflow-x-auto rounded-xl border border-border bg-card shadow-sm">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 min-w-[84px] border-b border-r border-border bg-muted/60 px-3 py-2.5 text-left font-medium text-muted-foreground">
                Period
              </th>
              {days.map((d) => (
                <th
                  key={d}
                  className="min-w-[155px] border-b border-r border-border bg-muted/60 px-3 py-2.5 text-center font-semibold last:border-r-0"
                >
                  {d}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {hours.map((h, hi) => (
              <tr key={h} style={{ height: ROW_HEIGHT }}>
                <td className="sticky left-0 z-10 border-b border-r border-border bg-muted/30 px-3 py-2 font-medium text-muted-foreground">
                  {h}
                </td>
                {days.map((d, di) => {
                  if (blocked[hi][di]) return null;
                  const cellEntries = starts[hi][di];
                  const state = slotStatus?.get(`${d}::${h}`) ?? null;

                  if (cellEntries.length === 0) {
                    return (
                      <td
                        key={d}
                        className="border-b border-r border-border p-1 last:border-r-0"
                      >
                        <PortalDropCell
                          day={d}
                          hour={h}
                          dragging={Boolean(activeId)}
                          slotState={state}
                        />
                      </td>
                    );
                  }

                  const rows = span[hi][di];
                  return (
                    <td
                      key={d}
                      className="border-b border-r border-border p-1 align-top last:border-r-0"
                      rowSpan={rows}
                    >
                      <div
                        className="flex flex-col gap-1"
                        style={{ height: rows * ROW_HEIGHT - CELL_PADDING }}
                      >
                        {cellEntries.map((entry) => (
                          <PortalDraggableCard
                            key={entry.activityId}
                            entry={entry}
                            day={d}
                            hour={h}
                            isDragging={activeId === String(entry.activityId)}
                            hasPending={pendingActivityIds.has(entry.activityId)}
                            slotState={state}
                            onClick={() => onClickEntry(entry)}
                          />
                        ))}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <DragOverlay>
        {activeEntry ? (
          <div className="rotate-2 opacity-90 shadow-xl">
            <PortalCardBody entry={activeEntry} hasPending={false} />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

function PortalDropCell({
  day,
  hour,
  dragging,
  slotState,
}: {
  day: string;
  hour: string;
  dragging: boolean;
  slotState: "free" | "clash" | null;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `drop::${day}::${hour}`,
  });

  return (
    <div
      ref={setNodeRef}
      style={{ height: ROW_HEIGHT - CELL_PADDING }}
      className={cn(
        "rounded-md border border-dashed transition-colors",
        isOver &&
          slotState === "free" &&
          "border-emerald-500 bg-emerald-500/25",
        isOver &&
          slotState === "clash" &&
          "border-amber-500 bg-amber-500/25",
        !isOver &&
          dragging &&
          slotState === "free" &&
          "border-emerald-500/70 bg-emerald-500/10",
        !isOver &&
          dragging &&
          slotState === "clash" &&
          "border-amber-500/50 bg-amber-500/10",
        !isOver && dragging && !slotState && "border-border/40 bg-muted/30",
        !dragging && "border-border/50"
      )}
    />
  );
}

function PortalDraggableCard({
  entry,
  day,
  hour,
  isDragging,
  hasPending,
  slotState,
  onClick,
}: {
  entry: TimetableEntry;
  day: string;
  hour: string;
  isDragging: boolean;
  hasPending: boolean;
  slotState: "free" | "clash" | null;
  onClick: () => void;
}) {
  const { setNodeRef: setDragRef, listeners, attributes, transform } =
    useDraggable({
      id: String(entry.activityId),
    });
  const { setNodeRef: setDropRef, isOver } = useDroppable({
    id: `drop::${day}::${hour}`,
  });

  const style = transform
    ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` }
    : undefined;

  return (
    <div
      ref={(node) => {
        setDragRef(node);
        setDropRef(node);
      }}
      style={style}
      {...listeners}
      {...attributes}
      onClick={onClick}
      className={cn(
        "min-h-0 flex-1 rounded-md transition-opacity",
        isDragging && "opacity-40",
        isOver &&
          (slotState === "free"
            ? "ring-2 ring-emerald-500 ring-offset-1"
            : "ring-2 ring-amber-500 ring-offset-1")
      )}
    >
      <PortalCardBody entry={entry} hasPending={hasPending} />
    </div>
  );
}

function PortalCardBody({
  entry,
  hasPending,
}: {
  entry: TimetableEntry;
  hasPending: boolean;
}) {
  const color = subjectColor(entry.subjectName);
  return (
    <div
      className="group flex h-full w-full cursor-grab flex-col overflow-hidden rounded-md border-l-4 p-2 text-left transition-shadow hover:shadow-md active:cursor-grabbing"
      style={{
        borderLeftColor: color,
        backgroundColor: `${color}16`,
      }}
    >
      <div className="flex items-start justify-between gap-1">
        <span className="text-xs font-semibold leading-tight">
          {entry.subjectName || "Class"}
        </span>
        <div className="flex items-center gap-1 shrink-0">
          {hasPending && (
            <span
              title="Pending schedule change request"
              className="rounded bg-amber-500/20 px-1 py-0.5 text-[9px] font-bold text-amber-700 dark:text-amber-300"
            >
              Req.
            </span>
          )}
          <Move className="h-3 w-3 opacity-0 transition-opacity group-hover:opacity-60" />
        </div>
      </div>

      {entry.teacherNames.length > 0 && (
        <span className="mt-0.5 truncate text-[10px] text-muted-foreground">
          {entry.teacherNames.join(", ")}
        </span>
      )}
      {entry.room && (
        <span className="text-[10px] text-muted-foreground">
          Room: {entry.room}
        </span>
      )}
      {entry.studentNames.length > 0 && (
        <span className="mt-0.5 line-clamp-1 text-[10px] text-muted-foreground">
          {entry.studentNames.join(", ")}
        </span>
      )}
      <span className="mt-auto pt-0.5 text-[9px] uppercase tracking-wide text-muted-foreground/70">
        #{entry.activityId} · {entry.duration}h
      </span>
    </div>
  );
}

function RequestStatusPill({
  status,
}: {
  status: ScheduleChangeRequest["status"];
}) {
  if (status === "approved") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
        <CheckCircle2 className="h-3 w-3" />
        Approved
      </span>
    );
  }
  if (status === "denied") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-destructive/15 px-2 py-0.5 text-[10px] font-bold text-destructive">
        <X className="h-3 w-3" />
        Denied
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
      <Clock className="h-3 w-3" />
      Pending
    </span>
  );
}
