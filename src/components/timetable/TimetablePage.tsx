"use client";

import { useNavigate, useParams } from "react-router-dom";
import { useProjectStore } from "@/lib/store";
import {
  saveTimetable,
  exportProjectUrl,
  fetchGeneratedTimetables,
  updateGeneratedTimetable,
} from "@/lib/api";
import { ProjectLoadState } from "@/components/app/ProjectLoadState";
import { PdfDownloadMenu } from "@/components/timetable/PdfDownloadMenu";
import { useEffect, useMemo, useState } from "react";
import {
  DndContext,
  PointerSensor,
  useSensor,
  useSensors,
  useDraggable,
  useDroppable,
  DragOverlay,
  closestCenter,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { toast } from "@/hooks/use-toast";
import {
  ArrowLeft,
  Save,
  Loader2,
  Sparkles,
  CalendarClock,
  Users,
  DoorOpen,
  GraduationCap,
  LayoutGrid,
  Pencil,
  AlertTriangle,
  CheckCircle2,
  Download,
  X,
  Move,
  Lock,
  LockOpen,
  Radio,
  ShieldCheck,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui";
import {
  buildMatrix,
  findConflicts,
  checkMove,
  checkSwap,
  applyMove,
  applySwap,
  occupancyStats,
  roomResources,
  studentResources,
  subjectColor,
  teacherResources,
  type Conflict,
} from "@/lib/fet/timetable-utils";
import type { Project, TimetableEntry } from "@/lib/fet/types";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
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
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

type ViewKind = "teacher" | "room" | "student";

/**
 * One period row, in pixels. Sized tall enough so a 1-hour card cleanly displays
 * subject, teacher initials, room, student group, and activity ID without clipping.
 */
const ROW_HEIGHT = 88;
/** Vertical padding the p-1 on each <td> contributes. */
const CELL_PADDING = 8;

export function TimetablePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const project = useProjectStore((s) => s.project);
  const save = useProjectStore((s) => s.save);
  const dirty = useProjectStore((s) => s.dirty);

  const [view, setView] = useState<ViewKind>("teacher");
  const [resourceId, setResourceId] = useState<string>("");
  const [editing, setEditing] = useState<TimetableEntry | null>(null);
  const [saving, setSaving] = useState(false);
  const [latestRecordId, setLatestRecordId] = useState<string | null>(null);
  const [isTentative, setIsTentative] = useState(false);
  const [isFinalized, setIsFinalized] = useState(false);
  const [togglingTentative, setTogglingTentative] = useState(false);
  const [finalizing, setFinalizing] = useState(false);

  useEffect(() => {
    if (!project?.id) return;
    let mounted = true;
    fetchGeneratedTimetables(project.id)
      .then((forProject) => {
        if (!mounted) return;
        const tent = forProject.find((t) => t.isTentative);
        const target = tent ?? forProject[0] ?? null;
        setLatestRecordId(target?.id ?? null);
        setIsTentative(Boolean(tent));
        setIsFinalized(Boolean(tent?.isFinalized));
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [project?.id, project?.timetable?.generatedAt]);

  const entries = project?.timetable?.entries ?? [];

  const resources = useMemo(() => {
    if (!project) return [];
    if (view === "teacher") return teacherResources(project);
    if (view === "room") return roomResources(project);
    return studentResources(project);
  }, [project, view]);

  // Keep a valid resource selected when view changes.
  const currentResource =
    resourceId && resources.some((r) => r.id === resourceId)
      ? resourceId
      : resources[0]?.id ?? "";
  const currentResourceLabel =
    resources.find((r) => r.id === currentResource)?.label ?? currentResource;

  const matrix = useMemo(() => {
    if (!project) return null;
    return buildMatrix(
      project,
      entries,
      currentResource
        ? { kind: view, id: currentResource }
        : null
    );
  }, [project, entries, view, currentResource]);

  if (!project) {
    return <ProjectLoadState label="Loading…" />;
  }

  if (!project.timetable || entries.length === 0) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <CalendarClock className="mx-auto h-12 w-12 text-muted-foreground" />
        <h1 className="mt-4 text-xl font-semibold">No timetable yet</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Generate a timetable first to view and edit it here.
        </p>
        <Button
          className="mt-5 gap-1.5"
          onClick={() => navigate(`/project/${id}/generate`)}
        >
          <Sparkles className="h-4 w-4" />
          Generate timetable
        </Button>
      </div>
    );
  }

  const stats = occupancyStats(project, entries);
  const lockedCount = entries.filter((e) => e.locked).length;

  const onMove = (entry: TimetableEntry, day: string, hour: string, room: string) => {
    const conflicts = findConflicts(
      project,
      entry,
      day,
      hour,
      room,
      entries
    );
    // Apply the move regardless (we surface conflicts as warnings).
    const newEntries = entries.map((e) =>
      e.activityId === entry.activityId
        ? { ...e, day, hour, room }
        : e
    );
    useProjectStore.getState().setTimetable({
      ...project.timetable!,
      entries: newEntries,
      warnings: conflicts.length
        ? [
            ...project.timetable!.warnings,
            `Manual move of #${entry.activityId}: ${conflicts.map((c) => c.message).join("; ")}`,
          ]
        : project.timetable!.warnings,
    });
    setEditing(null);
  };

  // Drag-and-drop: move an activity to an empty slot, or swap two activities.
  // Only applies if there are NO conflicts; otherwise toasts and reverts.
  const onDragEnd = (activeId: string, targetDay: string, targetHour: string) => {
    const dragged = entries.find((e) => e.activityId === Number(activeId));
    if (!dragged || dragged.locked) return;
    // Don't drop onto itself.
    if (dragged.day === targetDay && dragged.hour === targetHour) return;

    // Only treat the drop as a swap if another card in the CURRENTLY VIEWED
    // resource's schedule occupies (targetDay, targetHour). Searching allEntries
    // would grab an unrelated class from another section/teacher and attempt a
    // bogus swap with it.
    const visibleEntries = matrix?.filtered ?? [];
    const target = visibleEntries.find(
      (e) =>
        e.day === targetDay &&
        e.hour === targetHour &&
        e.activityId !== dragged.activityId
    );

    if (target) {
      if (target.locked) {
        toast({
          title: "That activity is locked",
          description: `Unlock #${target.activityId} first to swap with it.`,
          variant: "destructive",
        });
        return;
      }
      // SWAP
      const conflicts = checkSwap(project, entries, dragged, target);
      if (conflicts.length) {
        toast({
          title: "Cannot swap — conflicts",
          description: conflicts.map((c) => c.message).join("; "),
          variant: "destructive",
        });
        return;
      }
      const newEntries = applySwap(entries, dragged.activityId, target.activityId);
      useProjectStore.getState().setTimetable({
        ...project.timetable!,
        entries: newEntries,
      });
      toast({
        title: "Swapped",
        description: `#${dragged.activityId} ↔ #${target.activityId}`,
      });
    } else {
      // MOVE
      const conflicts = checkMove(project, entries, dragged, targetDay, targetHour);
      if (conflicts.length) {
        toast({
          title: "Cannot move — conflicts",
          description: conflicts.map((c) => c.message).join("; "),
          variant: "destructive",
        });
        return;
      }
      const newEntries = applyMove(entries, dragged.activityId, targetDay, targetHour);
      useProjectStore.getState().setTimetable({
        ...project.timetable!,
        entries: newEntries,
      });
      toast({
        title: "Moved",
        description: `#${dragged.activityId} → ${targetDay} ${targetHour}`,
      });
    }
  };

  const onToggleLock = (activityId: number) => {
    if (!project.timetable) return;
    useProjectStore.getState().setTimetable({
      ...project.timetable,
      entries: entries.map((e) =>
        e.activityId === activityId ? { ...e, locked: !e.locked } : e
      ),
    });
  };

  const setAllLocks = (locked: boolean) => {
    if (!project.timetable) return;
    useProjectStore.getState().setTimetable({
      ...project.timetable,
      entries: entries.map((e) => ({ ...e, locked: locked || undefined })),
    });
  };

  const onSave = async () => {
    if (!project.timetable) return;
    setSaving(true);
    try {
      await saveTimetable(project, project.timetable);
    } finally {
      setSaving(false);
    }
  };

  const onExport = () => {
    if (!project.timetable) return;
    const rows = [["ActivityId", "Day", "Hour", "Room", "Subject", "Teachers", "Students", "Duration"]];
    for (const e of project.timetable.entries) {
      rows.push([
        String(e.activityId),
        e.day,
        e.hour,
        e.room,
        e.subjectName,
        e.teacherNames.join("|"),
        e.studentNames.join("|"),
        String(e.duration),
      ]);
    }
    const csv = rows
      .map((r) => r.map((c) => `"${(c ?? "").replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${project.name || "timetable"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-6">
      {/* Header */}
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2">
          <button
            onClick={() => navigate(`/project/${id}`)}
            className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-md border border-border hover:bg-accent"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Timetable</h1>
            <p className="text-sm text-muted-foreground">
              {project.name} · {project.timetable.engine === "fet" ? "FET" : "Fallback"} ·{" "}
              {new Date(project.timetable.generatedAt).toLocaleString()}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {latestRecordId && (
            <>
              <Button
                variant={isTentative ? "outline" : "default"}
                size="sm"
                disabled={togglingTentative || finalizing}
                onClick={async () => {
                  setTogglingTentative(true);
                  try {
                    if (dirty && project.timetable) {
                      await saveTimetable(project, project.timetable);
                    }
                    const nextFlag = !isTentative;
                    await updateGeneratedTimetable(latestRecordId, {
                      isTentative: nextFlag,
                    });
                    setIsTentative(nextFlag);
                    setIsFinalized(false);
                    toast({
                      title: nextFlag
                        ? "Assigned as Tentative Timetable"
                        : "Unpublished Timetable",
                      description: nextFlag
                        ? "Teachers and Students can now bind their schedule and submit change requests."
                        : "Unpublished from Teacher and Student portals.",
                    });
                  } catch (e) {
                    toast({
                      title: "Could not update tentative status",
                      description: (e as Error).message,
                      variant: "destructive",
                    });
                  } finally {
                    setTogglingTentative(false);
                  }
                }}
                className={cn(
                  "gap-1.5",
                  isTentative
                    ? "border-emerald-500/50 text-emerald-700 dark:text-emerald-300"
                    : "bg-emerald-600 text-white hover:bg-emerald-700"
                )}
              >
                {togglingTentative ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Radio className="h-3.5 w-3.5" />
                )}
                {isTentative
                  ? isFinalized
                    ? "Unpublish Finalized"
                    : "Tentative Active"
                  : "Set as Tentative"}
              </Button>

              {isTentative && !isFinalized && (
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button
                      size="sm"
                      disabled={finalizing || togglingTentative}
                      className="gap-1.5 bg-indigo-600 text-white hover:bg-indigo-700"
                    >
                      {finalizing ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <ShieldCheck className="h-3.5 w-3.5" />
                      )}
                      Finalize Timetable
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>
                        Finalize this tentative timetable?
                      </AlertDialogTitle>
                      <AlertDialogDescription>
                        Finalizing locks this schedule as the official routine
                        for Teachers and Students. Any remaining pending change
                        requests will be automatically denied, and new change
                        requests will no longer be accepted.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                      <AlertDialogAction
                        onClick={async () => {
                          setFinalizing(true);
                          try {
                            if (dirty && project.timetable) {
                              await saveTimetable(project, project.timetable);
                            }
                            await updateGeneratedTimetable(latestRecordId, {
                              isFinalized: true,
                            });
                            setIsTentative(true);
                            setIsFinalized(true);
                            toast({
                              title: "Timetable Finalized",
                              description:
                                "Pending change requests have been denied and future change requests are now closed.",
                            });
                          } catch (e) {
                            toast({
                              title: "Could not finalize timetable",
                              description: (e as Error).message,
                              variant: "destructive",
                            });
                          } finally {
                            setFinalizing(false);
                          }
                        }}
                        className="bg-indigo-600 text-white hover:bg-indigo-700"
                      >
                        Finalize Timetable
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              )}

              {isTentative && isFinalized && (
                <span className="inline-flex h-8 items-center gap-1.5 rounded-md border border-indigo-500/40 bg-indigo-500/10 px-3 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Finalized
                </span>
              )}
            </>
          )}
          <PdfDownloadMenu
            project={project}
            timetable={project.timetable}
            isTentative={isTentative && !isFinalized}
            isFinalized={isFinalized}
            currentView={
              currentResource
                ? {
                    kind: view,
                    id: currentResource,
                    label: currentResourceLabel,
                  }
                : null
            }
          />
          <a
            href={exportProjectUrl(project.id)}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-sm font-medium hover:bg-accent"
            title="Download the .fet source file for this project"
          >
            <Download className="h-3.5 w-3.5" />
            .fet
          </a>
          <Button
            variant="outline"
            size="sm"
            onClick={onExport}
            className="gap-1.5"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate(`/project/${id}/generate`)}
            className="gap-1.5"
            title={
              lockedCount > 0
                ? `${lockedCount} locked activit${lockedCount === 1 ? "y" : "ies"} will keep their slot`
                : "Build a new timetable from scratch"
            }
          >
            <Sparkles className="h-3.5 w-3.5" />
            Regenerate
          </Button>
          <Button
            size="sm"
            onClick={onSave}
            disabled={!dirty || saving}
            className="gap-1.5"
          >
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            Save changes
          </Button>
        </div>
      </div>

      {/* Stats */}
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile
          icon={<CalendarClock className="h-4 w-4" />}
          label="Scheduled"
          value={`${entries.length} / ${project.activities.filter((a) => a.active).length}`}
        />
        <StatTile
          icon={<LayoutGrid className="h-4 w-4" />}
          label="Utilization"
          value={`${stats.utilization}%`}
        />
        <StatTile
          icon={<AlertTriangle className="h-4 w-4" />}
          label="Unassigned"
          value={String(project.timetable.unassigned.length)}
          danger={project.timetable.unassigned.length > 0}
        />
        <StatTile
          icon={<CheckCircle2 className="h-4 w-4" />}
          label="Warnings"
          value={String(project.timetable.warnings.length)}
          danger={project.timetable.warnings.length > 0}
        />
      </div>

      {/* View selector + resource */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3">
        <Tabs value={view} onValueChange={(v) => { setView(v as ViewKind); setResourceId(""); }}>
          <TabsList>
            <TabsTrigger value="teacher" className="gap-1.5">
              <Users className="h-3.5 w-3.5" /> Teacher
            </TabsTrigger>
            <TabsTrigger value="room" className="gap-1.5">
              <DoorOpen className="h-3.5 w-3.5" /> Room
            </TabsTrigger>
            <TabsTrigger value="student" className="gap-1.5">
              <GraduationCap className="h-3.5 w-3.5" /> Students
            </TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">View:</span>
          <SearchableSelect
            value={currentResource}
            onValueChange={(v) => setResourceId(v)}
            placeholder="Select…"
            searchPlaceholder={
              view === "teacher"
                ? "Search teacher by initial or name…"
                : view === "student"
                  ? "Search student group or section…"
                  : "Search room…"
            }
            className="w-64"
            options={resources.map((r) => ({
              value: r.id,
              label: r.label,
              badge:
                "initial" in r && typeof r.initial === "string"
                  ? r.initial
                  : "level" in r && typeof r.level === "string"
                    ? r.level
                    : undefined,
            }))}
          />
        </div>
      </div>

      {/* Locks */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-3 py-2.5">
        <div className="flex items-center gap-2 text-sm">
          <Lock className="h-4 w-4 text-primary" />
          <span className="font-medium">
            {lockedCount} of {entries.length} locked
          </span>
          <span className="text-xs text-muted-foreground">
            Locked activities keep their day, hour and room when you regenerate;
            everything else is rescheduled around them.
          </span>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setAllLocks(true)}
            disabled={lockedCount === entries.length}
            className="gap-1.5"
          >
            <Lock className="h-3.5 w-3.5" />
            Lock all
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setAllLocks(false)}
            disabled={lockedCount === 0}
            className="gap-1.5"
          >
            <LockOpen className="h-3.5 w-3.5" />
            Unlock all
          </Button>
        </div>
      </div>

      {/* Matrix */}
      {matrix && currentResource ? (
        <TimetableMatrix
          matrix={matrix}
          project={project}
          allEntries={entries}
          onEdit={(e) => setEditing(e)}
          onToggleLock={onToggleLock}
          onDragEnd={onDragEnd}
        />
      ) : (
        <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center text-sm text-muted-foreground">
          {resources.length === 0
            ? `No ${view} resources to display.`
            : "Select a resource above to view its timetable."}
        </div>
      )}

      {/* Unassigned list */}
      {project.timetable.unassigned.length > 0 && (
        <div className="mt-5 rounded-xl border border-destructive/40 bg-destructive/5 p-4">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-destructive">
            <AlertTriangle className="h-4 w-4" />
            Unassigned activities ({project.timetable.unassigned.length})
          </h3>
          <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
            {project.timetable.unassigned.map((u) => (
              <li key={u.activityId} className="text-muted-foreground">
                Activity #{u.activityId} — {u.reason}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Edit dialog */}
      {editing && (
        <EditDialog
          entry={editing}
          project={project}
          entries={entries}
          onClose={() => setEditing(null)}
          onApply={onMove}
        />
      )}
    </div>
  );
}

function StatTile({
  icon,
  label,
  value,
  danger,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  danger?: boolean;
}) {
  return (
    <div className="rounded-xl border border-border bg-card p-3">
      <div
        className={cn(
          "flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide",
          danger ? "text-destructive" : "text-muted-foreground"
        )}
      >
        {icon}
        {label}
      </div>
      <div
        className={cn(
          "mt-1 text-xl font-semibold tabular-nums",
          danger && "text-destructive"
        )}
      >
        {value}
      </div>
    </div>
  );
}

function TimetableMatrix({
  matrix,
  project,
  allEntries,
  onEdit,
  onToggleLock,
  onDragEnd,
}: {
  matrix: ReturnType<typeof buildMatrix>;
  project: Project;
  /** Every entry, not just the filtered view: a clash can involve an
      activity belonging to a different teacher, room or student set. */
  allEntries: TimetableEntry[];
  onEdit: (e: TimetableEntry) => void;
  onToggleLock: (activityId: number) => void;
  onDragEnd: (activeId: string, targetDay: string, targetHour: string) => void;
}) {
  const { days, hours, starts, blocked, span, filtered } = matrix;
  const [activeId, setActiveId] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } })
  );

  const activeEntry = activeId
    ? filtered.find((e) => String(e.activityId) === activeId) ?? null
    : null;

  // While a card is held, work out which slots it could legally take so the
  // grid can show them instead of making the user drop and find out.
  const freeSlots = useMemo(() => {
    if (!activeEntry) return null;
    const ok = new Set<string>();
    for (const d of days) {
      for (let hi = 0; hi < hours.length; hi++) {
        // A multi-hour activity must fit before the day ends.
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
        if (conflicts.length === 0) ok.add(`${d}::${h}`);
      }
    }
    return ok;
  }, [activeEntry, days, hours, filtered, allEntries, project]);

  const handleDragStart = (e: DragStartEvent) => {
    setActiveId(String(e.active.id));
  };
  const handleDragEnd = (e: DragEndEvent) => {
    setActiveId(null);
    const { active, over } = e;
    if (!over) return;
    // over.id format: "drop::DAY::HOUR"
    const parts = String(over.id).split("::");
    if (parts.length !== 3 || parts[0] !== "drop") return;
    const [, day, hour] = parts;
    onDragEnd(String(active.id), day, hour);
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setActiveId(null)}
    >
      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 min-w-[80px] border-b border-r border-border bg-muted/60 px-3 py-2 text-left font-medium text-muted-foreground">
                Time
              </th>
              {days.map((d, di) => (
                <th
                  key={d}
                  className={cn(
                    "min-w-[150px] border-b border-border bg-muted/60 px-3 py-2 text-center font-semibold",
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
                  // A cell reached by a multi-hour activity from an earlier row
                  // is owned by that activity's <td>; emitting anything here
                  // would shift the rest of the row sideways.
                  if (blocked[hi][di]) return null;

                  const cellEntries = starts[hi][di];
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
                        <DropCell
                          day={d}
                          hour={h}
                          active={Boolean(activeId)}
                          free={freeSlots?.has(`${d}::${h}`) ?? false}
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
                          <DraggableActivityCell
                            key={entry.activityId}
                            entry={entry}
                            day={d}
                            hour={h}
                            isDragging={activeId === String(entry.activityId)}
                            swapFree={freeSlots?.has(`${d}::${h}`) ?? false}
                            onClick={() => onEdit(entry)}
                            onToggleLock={() => onToggleLock(entry.activityId)}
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
            className="flex flex-col rotate-2 opacity-85 shadow-lg"
          >
            <ActivityCell entry={activeEntry} onClick={() => {}} />
          </div>
        ) : null}
      </DragOverlay>
      {activeId && (
        <p className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <span className="inline-block h-2.5 w-2.5 rounded-sm border border-emerald-500 bg-emerald-500/25" />
          Green slots take this activity without a clash — everything else is
          blocked. Drop on an empty cell to move, or on another activity to
          swap.
        </p>
      )}
    </DndContext>
  );
}

// An empty cell that accepts dropped activities.
function DropCell({
  day,
  hour,
  active,
  free,
}: {
  day: string;
  hour: string;
  active: boolean;
  /** True when the held activity would land here without any conflict. */
  free: boolean;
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
        isOver && free && "border-emerald-500 bg-emerald-500/25",
        isOver && !free && "border-destructive bg-destructive/15",
        !isOver &&
          active &&
          free &&
          "border-emerald-500/70 bg-emerald-500/10",
        !isOver && active && !free && "border-border/40 bg-muted/30",
        !active && "border-border/60"
      )}
    />
  );
}

// A draggable activity cell that is also a droppable swap target.
function DraggableActivityCell({
  entry,
  day,
  hour,
  isDragging,
  swapFree,
  onClick,
  onToggleLock,
}: {
  entry: TimetableEntry;
  day: string;
  hour: string;
  isDragging: boolean;
  /** True when swapping the held activity with this one causes no conflict. */
  swapFree: boolean;
  onClick: () => void;
  onToggleLock: () => void;
}) {
  const { setNodeRef: setDragRef, listeners, attributes, transform } =
    useDraggable({ id: String(entry.activityId), disabled: entry.locked });
  const { setNodeRef: setDropRef, isOver } = useDroppable({
    id: `drop::${day}::${hour}`,
    disabled: entry.locked,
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
      className={cn(
        "flex min-h-0 flex-1 flex-col rounded-md transition-opacity",
        isDragging && "opacity-40",
        isOver &&
          (swapFree
            ? "ring-2 ring-emerald-500 ring-offset-1"
            : "ring-2 ring-destructive ring-offset-1")
      )}
    >
      <ActivityCell
        entry={entry}
        onClick={onClick}
        onToggleLock={onToggleLock}
      />
    </div>
  );
}

function ActivityCell({
  entry,
  onClick,
  onToggleLock,
}: {
  entry: TimetableEntry;
  onClick: () => void;
  onToggleLock?: () => void;
}) {
  const color = subjectColor(entry.subjectName);
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClick();
        }
      }}
      className={cn(
        "group flex w-full flex-1 flex-col rounded-md border-l-4 px-2 py-1.5 text-left transition-shadow hover:shadow-md",
        entry.locked
          ? "cursor-pointer ring-1 ring-inset ring-primary/40"
          : "cursor-grab active:cursor-grabbing"
      )}
      style={{
        borderLeftColor: color,
        backgroundColor: `${color}14`,
      }}
    >
      <div className="flex shrink-0 items-start justify-between gap-1">
        <span
          className="truncate text-xs font-semibold leading-tight"
          title={entry.subjectName || "(no subject)"}
        >
          {entry.subjectName || "(no subject)"}
        </span>
        <div className="flex shrink-0 items-center gap-0.5">
          {onToggleLock && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onToggleLock();
              }}
              onPointerDown={(e) => e.stopPropagation()}
              title={
                entry.locked
                  ? "Locked — keeps this slot when regenerating. Click to unlock."
                  : "Lock to this slot so regenerating keeps it here"
              }
              aria-label={entry.locked ? "Unlock activity" : "Lock activity"}
              className={cn(
                "rounded p-0.5 transition-opacity hover:bg-background/60",
                entry.locked
                  ? "text-primary opacity-100"
                  : "opacity-0 group-hover:opacity-60"
              )}
            >
              {entry.locked ? (
                <Lock className="h-3 w-3" />
              ) : (
                <LockOpen className="h-3 w-3" />
              )}
            </button>
          )}
          {!entry.locked && (
            <div className="flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-60">
              <Move className="h-3 w-3" />
              <Pencil className="h-3 w-3" />
            </div>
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
          📍 {entry.room}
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

function EditDialog({
  entry,
  project,
  entries,
  onClose,
  onApply,
}: {
  entry: TimetableEntry;
  project: ReturnType<typeof useProjectStore.getState>["project"];
  entries: TimetableEntry[];
  onClose: () => void;
  onApply: (entry: TimetableEntry, day: string, hour: string, room: string) => void;
}) {
  const [day, setDay] = useState(entry.day);
  const [hour, setHour] = useState(entry.hour);
  const [room, setRoom] = useState(entry.room);
  const [conflicts, setConflicts] = useState<Conflict[]>([]);

  const recompute = (d: string, h: string, r: string) => {
    if (!project) return;
    setConflicts(findConflicts(project, entry, d, h, r, entries));
  };

  const realRooms = project?.rooms.filter((r) => !r.virtual) ?? [];

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Pencil className="h-4 w-4" />
            Edit activity #{entry.activityId}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="rounded-lg border border-border bg-muted/30 p-3 text-sm">
            <div className="font-medium">{entry.subjectName || "(no subject)"}</div>
            <div className="mt-0.5 text-xs text-muted-foreground">
              {entry.teacherNames.join(", ")} · {entry.studentNames.join(", ")}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs font-medium text-muted-foreground">Day</label>
              <Select
                value={day}
                onValueChange={(v) => {
                  setDay(v);
                  recompute(v, hour, room);
                }}
              >
                <SelectTrigger className="mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {project?.days.map((d) => (
                    <SelectItem key={d.name} value={d.name}>
                      {d.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground">
                Start hour
              </label>
              <Select
                value={hour}
                onValueChange={(v) => {
                  setHour(v);
                  recompute(day, v, room);
                }}
              >
                <SelectTrigger className="mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {project?.hours.map((h) => (
                    <SelectItem
                      key={h.name}
                      value={h.name}
                      disabled={
                        project.hours.indexOf(h) + entry.duration >
                        project.hours.length
                      }
                    >
                      {h.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="sm:col-span-2">
              <label className="text-xs font-medium text-muted-foreground">
                Room
              </label>
              <Select
                value={room === "" ? "__none__" : room}
                onValueChange={(v) => {
                  const next = v === "__none__" ? "" : v;
                  setRoom(next);
                  recompute(day, hour, next);
                }}
              >
                <SelectTrigger className="mt-1">
                  <SelectValue placeholder="No room" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">(no room)</SelectItem>
                  {realRooms.map((r) => (
                    <SelectItem key={r.id} value={r.name}>
                      {r.name} · cap {r.capacity}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Conflicts */}
          {conflicts.length > 0 ? (
            <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3">
              <div className="flex items-center gap-2 text-sm font-medium text-destructive">
                <AlertTriangle className="h-4 w-4" />
                {conflicts.length} conflict(s) at this slot
              </div>
              <ul className="mt-1.5 space-y-0.5 text-xs text-destructive">
                {conflicts.map((c, i) => (
                  <li key={i}>• {c.message}</li>
                ))}
              </ul>
              <p className="mt-2 text-[11px] text-muted-foreground">
                You can still apply the move — conflicts will be recorded as
                warnings.
              </p>
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-700 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4" />
              No conflicts at this slot.
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} className="gap-1.5">
            <X className="h-3.5 w-3.5" />
            Cancel
          </Button>
          <Button onClick={() => onApply(entry, day, hour, room)}>
            Apply move
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
