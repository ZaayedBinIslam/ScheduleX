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
  bindPortalResourceApi,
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
  entryMatchesStudentSet,
  studentResources,
  subjectColor,
  teacherResources,
  type Conflict,
} from "@/lib/fet/timetable-utils";
import { PdfDownloadMenu } from "@/components/timetable/PdfDownloadMenu";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { toast } from "@/hooks/use-toast";
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  GraduationCap,
  Link2,
  Loader2,
  Lock,
  Move,
  RefreshCw,
  Send,
  ShieldCheck,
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
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

const ROW_HEIGHT = 88;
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

  const [bundle, setBundle] = useState<TentativeTimetableBundle | null>(null);
  const [requests, setRequests] = useState<ScheduleChangeRequest[]>([]);
  const [loading, setLoading] = useState(true);

  // Unbound candidate selection & binding progress
  const [candidateId, setCandidateId] = useState<string>("");
  const [bindingBusy, setBindingBusy] = useState(false);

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
        title: "Could not load timetable",
        description: (e as Error).message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const project = bundle?.project ?? null;
  const entries = bundle?.timetable.entries ?? [];
  const binding = bundle?.binding ?? null;
  const isBound = Boolean(binding);
  const isFinalized = Boolean(bundle?.isFinalized);

  const teacherList = useMemo(
    () => (project ? teacherResources(project) : []),
    [project]
  );

  const studentList = useMemo(() => {
    if (!project) return [];
    const all = studentResources(project);
    const groups = all.filter((s) => s.level === "group");
    const subgroups = all.filter((s) => s.level === "subgroup");
    const years = all.filter((s) => s.level === "year");
    return [...groups, ...subgroups, ...years];
  }, [project]);

  const dropdownOptions = useMemo(() => {
    if (isTeacher) {
      return teacherList.map((t) => ({
        value: t.id,
        label: t.label,
        badge: t.initial,
        keywords: [t.name, t.initial],
      }));
    }
    return studentList.map((s) => ({
      value: s.id,
      label: s.label,
      badge: s.level,
      keywords: [s.shortName, s.yearName],
    }));
  }, [isTeacher, teacherList, studentList]);

  // Once bound, the user is locked to binding.resourceId for this timetable period.
  // Before binding, they can select a candidate to preview before confirming.
  const activeResourceId = useMemo(() => {
    if (binding) return binding.resourceId;
    if (
      candidateId &&
      dropdownOptions.some((opt) => opt.value === candidateId)
    ) {
      return candidateId;
    }
    return "";
  }, [binding, candidateId, dropdownOptions]);

  const activeResourceLabel = useMemo(() => {
    if (binding) {
      const liveMatch = dropdownOptions.find(
        (o) => o.value === binding.resourceId
      );
      return liveMatch?.label ?? binding.resourceLabel;
    }
    return (
      dropdownOptions.find((o) => o.value === activeResourceId)?.label ?? ""
    );
  }, [binding, dropdownOptions, activeResourceId]);

  const handleConfirmBind = async () => {
    if (!bundle || !candidateId) return;
    setBindingBusy(true);
    try {
      const createdBinding = await bindPortalResourceApi({
        timetableId: bundle.timetableId,
        resourceId: candidateId,
      });
      setBundle((prev) =>
        prev ? { ...prev, binding: createdBinding } : prev
      );
      toast({
        title: isTeacher
          ? "Teacher Profile Bound"
          : "Student Group Bound",
        description: `Your account is now bound to "${createdBinding.resourceLabel}" for this timetable period.`,
      });
    } catch (e) {
      toast({
        title: "Could not bind selection",
        description: (e as Error).message,
        variant: "destructive",
      });
    } finally {
      setBindingBusy(false);
    }
  };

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

  const manualPreview = useMemo(() => {
    if (!manualEntry || !project || !manualDay || !manualHour) return null;
    if (manualDay === manualEntry.day && manualHour === manualEntry.hour) {
      return null;
    }
    const visibleEntries = matrix?.filtered ?? [];
    const swapTarget =
      visibleEntries.find(
        (e) =>
          e.activityId !== manualEntry.activityId &&
          e.day === manualDay &&
          e.hour === manualHour
      ) ?? null;
    const conflicts = swapTarget
      ? checkSwap(project, entries, manualEntry, swapTarget)
      : checkMove(project, entries, manualEntry, manualDay, manualHour);
    return { swapTarget, conflicts };
  }, [manualEntry, project, manualDay, manualHour, matrix, entries]);

  const openProposal = (
    entry: TimetableEntry,
    targetDay: string,
    targetHour: string
  ) => {
    if (!project) return;
    if (isFinalized) {
      toast({
        title: "Timetable Finalized",
        description:
          "This timetable has been finalized by the Scheduler. Change requests are denied.",
        variant: "destructive",
      });
      return;
    }
    if (!isBound) {
      toast({
        title: isTeacher
          ? "Bind your teacher name first"
          : "Bind your student group first",
        description:
          "Confirm your binding above before submitting schedule change requests.",
        variant: "destructive",
      });
      return;
    }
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
    if (!proposal || !bundle || !binding) return;
    setSubmitting(true);
    try {
      const created = await createChangeRequest({
        timetableId: bundle.timetableId,
        resourceKind: binding.resourceKind,
        resourceId: binding.resourceId,
        resourceLabel: binding.resourceLabel,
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
        title: "Change request denied",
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
        <p className="text-sm">Loading Timetable…</p>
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
          Once a timetable is marked tentative, you will be able to bind your{" "}
          {isTeacher ? "teacher profile" : "student group"}, view your schedule,
          download PDFs, and request period changes.
        </p>
        <Button onClick={loadData} variant="outline" className="mt-6 gap-1.5">
          <RefreshCw className="h-4 w-4" />
          Check Again
        </Button>
      </div>
    );
  }

  const readOnly = !isBound || isFinalized;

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

              {isFinalized ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-indigo-500/40 bg-indigo-500/15 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Finalized Timetable · {bundle.timetableName}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                  Tentative Timetable · {bundle.timetableName}
                </span>
              )}
            </div>

            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
              {project.institution.name || project.name}
            </h1>
            <p className="max-w-2xl text-sm text-muted-foreground">
              {isFinalized
                ? "This routine has been finalized by the Scheduler. You can view your bound schedule and download PDFs, while new schedule change requests are closed."
                : isBound
                  ? isTeacher
                    ? "Your account is bound to your teacher schedule for this tentative period. Drag any class period onto another slot (or click a class card) to request a schedule change."
                    : "Your account is bound to your student group for this routine period. Drag any class period onto another slot (or click a class card) to request a change."
                  : isTeacher
                    ? "Search and select your Teacher Name below to bind your account for this tentative timetable period."
                    : "Search and select your Student Group below to bind your account for this routine period."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <PdfDownloadMenu
              project={project}
              timetable={bundle.timetable}
              isTentative={!isFinalized}
              isFinalized={isFinalized}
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

      {/* Finalized Notice Banner */}
      {isFinalized && (
        <div className="flex items-start gap-3 rounded-xl border border-indigo-500/40 bg-indigo-500/10 p-4 text-sm">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-indigo-600 dark:text-indigo-400" />
          <div>
            <div className="font-semibold text-indigo-900 dark:text-indigo-200">
              Timetable Finalized — Change Requests Closed
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              The Scheduler finalized this timetable
              {bundle.finalizedAt
                ? ` on ${new Date(bundle.finalizedAt).toLocaleString()}`
                : ""}
              . Any new schedule change requests are automatically denied.
            </p>
          </div>
        </div>
      )}

      {/* Binding Section: Either One-Time Searchable Selector OR Locked Bound Badge */}
      {binding ? (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4 shadow-sm">
          <div className="flex items-center gap-3">
            <span
              className={cn(
                "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg",
                isTeacher
                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                  : "bg-sky-500/15 text-sky-700 dark:text-sky-300"
              )}
            >
              <Lock className="h-4 w-4" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  {isTeacher ? "Bound Teacher Profile" : "Bound Student Group"}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" />
                  Locked for Routine Period
                </span>
              </div>
              <div className="mt-0.5 text-base font-bold">
                {activeResourceLabel}
              </div>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            Bound on {new Date(binding.createdAt).toLocaleDateString()} for{" "}
            <strong>{bundle.timetableName}</strong>
          </p>
        </section>
      ) : (
        <section className="rounded-xl border-2 border-primary/30 bg-card p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1 max-w-xl">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-primary">
                <Link2 className="h-3.5 w-3.5" />
                One-Time Routine Binding Required
              </div>
              <h2 className="text-base font-semibold">
                {isTeacher
                  ? "Select Your Teacher Name to Bind Your Schedule"
                  : "Select Your Student Group to Bind Your Routine"}
              </h2>
              <p className="text-xs text-muted-foreground">
                {isTeacher
                  ? "Search and select your teacher name from the list below. Once confirmed, your account will be permanently bound to that teacher for the period of this tentative timetable."
                  : "Search and select your class / student group from the list below. Once confirmed, your account will be permanently bound to that group for this routine period."}
              </p>
            </div>

            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
              <SearchableSelect
                value={candidateId}
                onValueChange={setCandidateId}
                placeholder={
                  isTeacher
                    ? "Select teacher name…"
                    : "Select student group…"
                }
                searchPlaceholder={
                  isTeacher
                    ? "Search teacher by initial or name…"
                    : "Search student group or section…"
                }
                className="w-full sm:w-72"
                options={dropdownOptions}
              />

              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button
                    disabled={!candidateId || bindingBusy}
                    className="gap-1.5 shrink-0"
                  >
                    {bindingBusy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Link2 className="h-4 w-4" />
                    )}
                    Confirm & Bind
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>
                      Bind to &ldquo;{activeResourceLabel}&rdquo;?
                    </AlertDialogTitle>
                    <AlertDialogDescription>
                      This will bind your account to{" "}
                      <strong>{activeResourceLabel}</strong> for the entire
                      period of <strong>{bundle.timetableName}</strong>. You
                      will only be able to view and request schedule changes for
                      this {isTeacher ? "teacher" : "student group"} and cannot
                      switch to another one during this routine period.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction onClick={handleConfirmBind}>
                      Confirm Binding
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          </div>

          {candidateId && (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
              Previewing <strong>{activeResourceLabel}</strong> below. Click{" "}
              <strong>Confirm &amp; Bind</strong> above to lock in this{" "}
              {isTeacher ? "teacher profile" : "student group"} and enable
              schedule change requests.
            </div>
          )}
        </section>
      )}

      {/* Timetable Matrix */}
      {matrix && activeResourceId ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground px-1">
            <div className="flex items-center gap-2">
              {readOnly ? (
                <Lock className="h-3.5 w-3.5 text-muted-foreground" />
              ) : (
                <Move className="h-3.5 w-3.5 text-primary" />
              )}
              <span>
                Showing <strong>{matrix.filtered.length}</strong> scheduled
                class(es) for <strong>{activeResourceLabel}</strong>.{" "}
                {isFinalized
                  ? "Routine is finalized (view-only)."
                  : !isBound
                    ? "Confirm binding above to request changes."
                    : "Drag any class to another period (or click a card) to request a change."}
              </span>
            </div>
            {!readOnly && (
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-sm border border-emerald-500 bg-emerald-500/25" />
                  Conflict-free slot
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-sm border border-destructive bg-destructive/20" />
                  Conflict / unavailable slot
                </span>
              </div>
            )}
          </div>

          <PortalDraggableMatrix
            matrix={matrix}
            project={project}
            allEntries={entries}
            resourceKind={isTeacher ? "teacher" : "student"}
            resourceId={activeResourceId}
            pendingActivityIds={pendingActivityIds}
            readOnly={readOnly}
            onProposeMove={openProposal}
            onClickEntry={(entry) => {
              if (isFinalized) {
                toast({
                  title: "Timetable Finalized",
                  description:
                    "This timetable has been finalized. Change requests are denied.",
                  variant: "destructive",
                });
                return;
              }
              if (!isBound) {
                toast({
                  title: isTeacher
                    ? "Bind your teacher profile first"
                    : "Bind your student group first",
                  description:
                    "Click Confirm & Bind above before submitting change requests.",
                });
                return;
              }
              setManualEntry(entry);
              setManualDay(entry.day);
              setManualHour(entry.hour);
            }}
          />
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-border bg-card p-12 text-center text-sm text-muted-foreground">
          {isTeacher
            ? "Search and select your teacher name above to preview and bind your timetable."
            : "Search and select your student group above to preview and bind your timetable."}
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
            {isFinalized
              ? "No change requests were submitted before this timetable was finalized."
              : "You haven't submitted any change requests yet. Bind your schedule and drag a class card onto a new time slot to create one."}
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

                {r.status === "pending" && !isFinalized && (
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
                    Conflict-free slot! No teacher, room, student, or
                    availability clashes detected.
                  </span>
                </div>
              ) : (
                <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    {proposal.conflicts.length} conflict(s) detected at this
                    slot:
                  </div>
                  <ul className="mt-1 space-y-0.5 pl-4">
                    {proposal.conflicts.map((c, idx) => (
                      <li key={idx}>• {c.message}</li>
                    ))}
                  </ul>
                  <p className="mt-1.5 text-[11px] opacity-85">
                    The Scheduler will see these conflicts and cannot approve
                    this request until the clash is resolved.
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
      {manualEntry && !readOnly && (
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
            {manualPreview && (
              manualPreview.conflicts.length === 0 ? (
                <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>
                    {manualPreview.swapTarget
                      ? `Conflict-free swap with ${manualPreview.swapTarget.subjectName} (#${manualPreview.swapTarget.activityId}).`
                      : "Conflict-free slot! No teacher, student, room, or availability conflicts."}
                  </span>
                </div>
              ) : (
                <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    {manualPreview.conflicts.length} conflict(s) at {manualDay}{" "}
                    {manualHour}:
                  </div>
                  <ul className="mt-1 space-y-0.5 pl-4">
                    {manualPreview.conflicts.map((c, idx) => (
                      <li key={idx}>• {c.message}</li>
                    ))}
                  </ul>
                </div>
              )
            )}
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
  resourceKind,
  resourceId,
  pendingActivityIds,
  readOnly,
  onProposeMove,
  onClickEntry,
}: {
  matrix: ReturnType<typeof buildMatrix>;
  project: Project;
  allEntries: TimetableEntry[];
  resourceKind: "teacher" | "student";
  resourceId: string;
  pendingActivityIds: Set<number>;
  readOnly: boolean;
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

  // Slots blocked by BreakTimes or NotAvailable constraints for this teacher/student
  const unavailableSlots = useMemo(() => {
    const set = new Set<string>();
    for (const c of project.timeConstraints ?? []) {
      if (!c.active) continue;
      if (c.type === "BreakTimes" && c.breakTimes?.length) {
        for (const s of c.breakTimes) set.add(`${s.day}::${s.hour}`);
      } else if (
        resourceKind === "teacher" &&
        c.type === "TeacherNotAvailable" &&
        c.teacherId === resourceId
      ) {
        for (const s of c.notAvailableTimes ?? []) set.add(`${s.day}::${s.hour}`);
      } else if (
        resourceKind === "student" &&
        c.type === "StudentsSetNotAvailable" &&
        c.studentsSetId &&
        entryMatchesStudentSet(project, [resourceId], c.studentsSetId)
      ) {
        for (const s of c.notAvailableTimes ?? []) set.add(`${s.day}::${s.hour}`);
      }
    }
    return set;
  }, [project, resourceKind, resourceId]);

  const slotInfo = useMemo(() => {
    if (!activeEntry || readOnly) return null;
    const map = new Map<
      string,
      { state: "free" | "clash"; tooltip: string }
    >();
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
        map.set(`${d}::${h}`, {
          state: conflicts.length === 0 ? "free" : "clash",
          tooltip:
            conflicts.length === 0
              ? "Conflict-free slot"
              : conflicts.map((c) => c.message).join("; "),
        });
      }
    }
    return map;
  }, [activeEntry, readOnly, days, hours, filtered, allEntries, project]);

  const handleDragStart = (e: DragStartEvent) => {
    if (readOnly) return;
    setActiveId(String(e.active.id));
  };

  const handleDragEnd = (e: DragEndEvent) => {
    const dragged = activeEntry;
    setActiveId(null);
    if (readOnly || !dragged || !e.over) return;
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
              {days.map((d, di) => (
                <th
                  key={d}
                  className={cn(
                    "min-w-[155px] border-b border-border bg-muted/60 px-3 py-2.5 text-center font-semibold",
                    di < days.length - 1 && "border-r"
                  )}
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
                  const info = slotInfo?.get(`${d}::${h}`) ?? null;
                  const state = info?.state ?? null;
                  const isUnavailable = unavailableSlots.has(`${d}::${h}`);
                  const isLastCol = di === days.length - 1;

                  if (cellEntries.length === 0) {
                    return (
                      <td
                        key={d}
                        className={cn(
                          "border-b border-border p-1",
                          !isLastCol && "border-r"
                        )}
                      >
                        <PortalDropCell
                          day={d}
                          hour={h}
                          disabled={readOnly}
                          dragging={Boolean(activeId)}
                          slotState={state}
                          isUnavailable={isUnavailable}
                          tooltip={info?.tooltip}
                        />
                      </td>
                    );
                  }

                  const rows = span[hi][di];
                  return (
                    <td
                      key={d}
                      className={cn(
                        "border-b border-border p-1 align-top",
                        !isLastCol && "border-r"
                      )}
                      rowSpan={rows}
                    >
                      <div
                        className="flex flex-col gap-1"
                        style={{ minHeight: rows * ROW_HEIGHT - CELL_PADDING }}
                      >
                        {cellEntries.map((entry) => (
                          <PortalDraggableCard
                            key={entry.activityId}
                            entry={entry}
                            day={d}
                            hour={h}
                            readOnly={readOnly}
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
          <div
            style={{ width: 175, minHeight: ROW_HEIGHT - CELL_PADDING }}
            className="flex flex-col rotate-2 opacity-90 shadow-xl"
          >
            <PortalCardBody
              entry={activeEntry}
              hasPending={false}
              readOnly={false}
            />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

function PortalDropCell({
  day,
  hour,
  disabled,
  dragging,
  slotState,
  isUnavailable,
  tooltip,
}: {
  day: string;
  hour: string;
  disabled: boolean;
  dragging: boolean;
  slotState: "free" | "clash" | null;
  isUnavailable: boolean;
  tooltip?: string;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `drop::${day}::${hour}`,
    disabled,
  });

  return (
    <div
      ref={setNodeRef}
      title={tooltip || (isUnavailable ? "Unavailable / blocked period" : undefined)}
      style={{ height: ROW_HEIGHT - CELL_PADDING }}
      className={cn(
        "flex items-center justify-center rounded-md border border-dashed transition-colors",
        isOver &&
          slotState === "free" &&
          "border-emerald-500 bg-emerald-500/25",
        isOver &&
          slotState === "clash" &&
          "border-destructive bg-destructive/25",
        !isOver &&
          dragging &&
          slotState === "free" &&
          "border-emerald-500/70 bg-emerald-500/10",
        !isOver &&
          dragging &&
          slotState === "clash" &&
          "border-destructive/60 bg-destructive/10",
        !isOver && dragging && !slotState && "border-border/40 bg-muted/30",
        !dragging &&
          (isUnavailable
            ? "border-border/40 bg-muted/40"
            : "border-border/50")
      )}
    >
      {dragging && slotState === "clash" ? (
        <span className="px-1 text-center text-[10px] font-medium text-destructive/80">
          Conflict
        </span>
      ) : !dragging && isUnavailable ? (
        <span className="px-1 text-center text-[10px] font-medium text-muted-foreground/60">
          Unavailable
        </span>
      ) : null}
    </div>
  );
}

function PortalDraggableCard({
  entry,
  day,
  hour,
  readOnly,
  isDragging,
  hasPending,
  slotState,
  onClick,
}: {
  entry: TimetableEntry;
  day: string;
  hour: string;
  readOnly: boolean;
  isDragging: boolean;
  hasPending: boolean;
  slotState: "free" | "clash" | null;
  onClick: () => void;
}) {
  const { setNodeRef: setDragRef, listeners, attributes, transform } =
    useDraggable({
      id: String(entry.activityId),
      disabled: readOnly,
    });
  const { setNodeRef: setDropRef, isOver } = useDroppable({
    id: `drop::${day}::${hour}`,
    disabled: readOnly,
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
        "flex min-h-0 flex-1 flex-col rounded-md transition-opacity",
        isDragging && "opacity-40",
        isOver &&
          !readOnly &&
          (slotState === "free"
            ? "ring-2 ring-emerald-500 ring-offset-1"
            : "ring-2 ring-destructive ring-offset-1")
      )}
    >
      <PortalCardBody
        entry={entry}
        hasPending={hasPending}
        readOnly={readOnly}
      />
    </div>
  );
}

function PortalCardBody({
  entry,
  hasPending,
  readOnly,
}: {
  entry: TimetableEntry;
  hasPending: boolean;
  readOnly: boolean;
}) {
  const color = subjectColor(entry.subjectName);
  return (
    <div
      className={cn(
        "group flex w-full flex-1 flex-col rounded-md border-l-4 px-2 py-1.5 text-left transition-shadow hover:shadow-md",
        readOnly
          ? "cursor-default"
          : "cursor-grab active:cursor-grabbing"
      )}
      style={{
        borderLeftColor: color,
        backgroundColor: `${color}16`,
      }}
    >
      <div className="flex shrink-0 items-start justify-between gap-1">
        <span
          className="truncate text-xs font-semibold leading-tight"
          title={entry.subjectName || "Class"}
        >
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
          {!readOnly && (
            <Move className="h-3 w-3 opacity-0 transition-opacity group-hover:opacity-60" />
          )}
        </div>
      </div>

      {entry.teacherNames.length > 0 && (
        <span
          className="mt-0.5 block shrink-0 truncate text-[10px] leading-tight text-muted-foreground"
          title={entry.teacherNames.join(", ")}
        >
          {entry.teacherNames.join(", ")}
        </span>
      )}
      {entry.room && (
        <span
          className="block shrink-0 truncate text-[10px] leading-tight text-muted-foreground"
          title={entry.room}
        >
          Room: {entry.room}
        </span>
      )}
      {entry.studentNames.length > 0 && (
        <span
          className="mt-0.5 block shrink-0 truncate text-[10px] leading-tight text-muted-foreground"
          title={entry.studentNames.join(", ")}
        >
          {entry.studentNames.join(", ")}
        </span>
      )}
      <span className="mt-auto shrink-0 pt-0.5 text-[9px] leading-none uppercase tracking-wide text-muted-foreground/70">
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
