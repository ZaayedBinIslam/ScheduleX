"use client";

import { useEffect, useState } from "react";
import {
  fetchChangeRequests,
  fetchGeneratedTimetables,
  resolveChangeRequestApi,
  type GeneratedTimetableItem,
  type ScheduleChangeRequest,
} from "@/lib/api";
import { toast } from "@/hooks/use-toast";
import {
  ArrowRight,
  Check,
  X,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  Clock,
  GraduationCap,
  Users,
  RefreshCw,
  ArrowLeftRight,
  MessageSquare,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export function SchedulerRequestsView({
  onResolved,
}: {
  onResolved?: () => void;
}) {
  const [requests, setRequests] = useState<ScheduleChangeRequest[]>([]);
  const [finalizedTimetable, setFinalizedTimetable] =
    useState<GeneratedTimetableItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"all" | "pending" | "approved" | "denied">(
    "pending"
  );
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const load = async () => {
    setLoading(true);
    try {
      const [list, tts] = await Promise.all([
        fetchChangeRequests(),
        fetchGeneratedTimetables().catch(() => [] as GeneratedTimetableItem[]),
      ]);
      setRequests(list);
      const activeFinal =
        tts.find((t) => t.isTentative && t.isFinalized) ?? null;
      setFinalizedTimetable(activeFinal);
    } catch (e) {
      toast({
        title: "Failed to load change requests",
        description: (e as Error).message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleResolve = async (
    req: ScheduleChangeRequest,
    action: "approve" | "deny"
  ) => {
    setBusyId(req.id);
    try {
      await resolveChangeRequestApi(req.id, {
        action,
        schedulerNote: notes[req.id]?.trim() || undefined,
      });
      await load();
      onResolved?.();
      toast({
        title:
          action === "approve"
            ? "Change request approved"
            : "Change request denied",
        description:
          action === "approve"
            ? `Updated tentative timetable: ${req.subjectName} moved to ${req.toDay} ${req.toHour}.`
            : `Marked ${req.requesterName}'s request as denied.`,
      });
    } catch (e) {
      toast({
        title: "Action failed",
        description: (e as Error).message,
        variant: "destructive",
      });
    } finally {
      setBusyId(null);
    }
  };

  const pendingCount = requests.filter((r) => r.status === "pending").length;
  const approvedCount = requests.filter((r) => r.status === "approved").length;
  const deniedCount = requests.filter((r) => r.status === "denied").length;

  const visible = requests.filter((r) =>
    filter === "all" ? true : r.status === filter
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">
            Schedule Change Requests
          </h2>
          <p className="text-sm text-muted-foreground">
            Review drag-and-drop period change proposals submitted by Teachers
            and Student Representatives. Approving a request updates the
            Tentative Timetable immediately.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={load}
          disabled={loading}
          className="gap-1.5"
        >
          <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
          Refresh
        </Button>
      </div>

      {/* Filter pills */}
      {finalizedTimetable && (
        <div className="flex items-start gap-3 rounded-xl border border-indigo-500/40 bg-indigo-500/10 p-4 text-sm">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-indigo-600 dark:text-indigo-400" />
          <div>
            <div className="font-semibold text-indigo-900 dark:text-indigo-200">
              Active Timetable Finalized ({finalizedTimetable.name})
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              This timetable has been finalized. Any pending requests were
              automatically denied and new change requests from Teachers and
              Students are blocked.
            </p>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { key: "pending", label: "Pending", count: pendingCount },
            { key: "approved", label: "Approved", count: approvedCount },
            { key: "denied", label: "Denied", count: deniedCount },
            { key: "all", label: "All Requests", count: requests.length },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            onClick={() => setFilter(tab.key)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors",
              filter === tab.key
                ? "bg-primary text-primary-foreground"
                : "border border-border bg-card text-muted-foreground hover:bg-accent hover:text-foreground"
            )}
          >
            <span>{tab.label}</span>
            <span
              className={cn(
                "rounded-full px-1.5 py-0.5 text-[10px] font-bold",
                filter === tab.key
                  ? "bg-primary-foreground/20 text-primary-foreground"
                  : "bg-muted text-foreground"
              )}
            >
              {tab.count}
            </span>
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex h-44 items-center justify-center text-sm text-muted-foreground">
          <Loader2 className="mr-2 h-5 w-5 animate-spin" />
          Loading change requests…
        </div>
      ) : visible.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card/50 py-16 text-center">
          <CheckCircle2 className="h-10 w-10 text-muted-foreground" />
          <h3 className="mt-3 text-base font-semibold">
            No {filter !== "all" ? filter : ""} change requests
          </h3>
          <p className="mt-1 max-w-md text-sm text-muted-foreground">
            When a Teacher or Student drags a class period to another slot in
            their portal, their request will appear here for review.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visible.map((r) => {
            const isBusy = busyId === r.id;
            const conflicts = r.liveConflicts ?? [];
            return (
              <div
                key={r.id}
                className="rounded-xl border border-border bg-card p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                          r.requesterRole === "teacher"
                            ? "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                            : "border-sky-300 bg-sky-50 text-sky-700 dark:border-sky-700 dark:bg-sky-950 dark:text-sky-300"
                        )}
                      >
                        {r.requesterRole === "teacher" ? (
                          <Users className="h-3 w-3" />
                        ) : (
                          <GraduationCap className="h-3 w-3" />
                        )}
                        {r.requesterRole === "teacher" ? "Teacher" : "Student"}
                      </span>
                      <span className="text-sm font-semibold">
                        {r.requesterName}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        ({r.resourceLabel})
                      </span>
                    </div>

                    <div className="text-base font-bold">
                      {r.subjectName}{" "}
                      <span className="text-xs font-normal text-muted-foreground">
                        · Activity #{r.activityId}
                        {r.timetableName ? ` · ${r.timetableName}` : ""}
                      </span>
                    </div>
                  </div>

                  <StatusBadge status={r.status} />
                </div>

                {/* Slot diff */}
                <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-border bg-muted/30 p-3 text-sm">
                  <div className="rounded-md border border-border bg-background px-3 py-1.5">
                    <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      Current Period
                    </div>
                    <div className="font-semibold">
                      {r.fromDay} · {r.fromHour}
                    </div>
                    {r.fromRoom && (
                      <div className="text-xs text-muted-foreground">
                        Room: {r.fromRoom}
                      </div>
                    )}
                  </div>

                  {r.swapWithActivityId != null ? (
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-700 dark:text-amber-300">
                      <ArrowLeftRight className="h-3.5 w-3.5" />
                      Swap with #{r.swapWithActivityId}
                      {r.swapSubjectName ? ` (${r.swapSubjectName})` : ""}
                    </div>
                  ) : (
                    <ArrowRight className="h-4 w-4 text-muted-foreground" />
                  )}

                  <div className="rounded-md border border-primary/40 bg-primary/5 px-3 py-1.5">
                    <div className="text-[10px] uppercase tracking-wide text-primary">
                      Requested Period
                    </div>
                    <div className="font-semibold">
                      {r.toDay} · {r.toHour}
                    </div>
                    {r.toRoom && (
                      <div className="text-xs text-muted-foreground">
                        Room: {r.toRoom}
                      </div>
                    )}
                  </div>
                </div>

                {r.reason && (
                  <div className="mt-3 flex items-start gap-2 rounded-lg bg-muted/40 px-3 py-2 text-xs">
                    <MessageSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    <div>
                      <span className="font-semibold">Requester note: </span>
                      <span className="text-muted-foreground">{r.reason}</span>
                    </div>
                  </div>
                )}

                {/* Live conflict check on pending requests */}
                {r.status === "pending" && (
                  <div className="mt-3 space-y-2">
                    {r.staleSlotWarning && (
                      <div className="flex items-center gap-2 rounded-lg border border-amber-400/50 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        <span>{r.staleSlotWarning}</span>
                      </div>
                    )}

                    {conflicts.length === 0 ? (
                      <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          0 Conflicts Detected — safe to approve immediately.
                        </span>
                      </div>
                    ) : (
                      <div className="rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs text-destructive">
                        <div className="flex items-center gap-1.5 font-semibold">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          {conflicts.length} live conflict(s) detected — approval blocked:
                        </div>
                        <ul className="mt-1 space-y-0.5 pl-4">
                          {conflicts.map((c, idx) => (
                            <li key={idx}>• {c.message}</li>
                          ))}
                        </ul>
                        <p className="mt-1.5 text-[11px] text-destructive/80">
                          Deny this request or resolve the conflict in the
                          Timetable Editor before approving.
                        </p>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-2">
                      <Input
                        value={notes[r.id] ?? ""}
                        onChange={(e) =>
                          setNotes((prev) => ({
                            ...prev,
                            [r.id]: e.target.value,
                          }))
                        }
                        placeholder="Optional response note to teacher/student…"
                        className="h-8 min-w-[220px] flex-1 text-xs"
                      />
                      <Button
                        size="sm"
                        disabled={isBusy || conflicts.length > 0}
                        title={
                          conflicts.length > 0
                            ? "Cannot approve while live conflicts exist"
                            : "Approve and update tentative timetable"
                        }
                        onClick={() => handleResolve(r, "approve")}
                        className="h-8 gap-1.5 bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Check className="h-3.5 w-3.5" />
                        )}
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={isBusy}
                        onClick={() => handleResolve(r, "deny")}
                        className="h-8 gap-1.5"
                      >
                        <X className="h-3.5 w-3.5" />
                        Deny
                      </Button>
                    </div>
                  </div>
                )}

                {r.status !== "pending" && r.schedulerNote && (
                  <div className="mt-2 text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">
                      Scheduler response:
                    </span>{" "}
                    {r.schedulerNote}
                  </div>
                )}

                <div className="mt-3 flex items-center justify-between text-[11px] text-muted-foreground">
                  <span>
                    Submitted {new Date(r.createdAt).toLocaleString()}
                  </span>
                  {r.resolvedAt && (
                    <span>
                      Resolved {new Date(r.resolvedAt).toLocaleString()}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function StatusBadge({
  status,
}: {
  status: ScheduleChangeRequest["status"];
}) {
  if (status === "approved") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/50 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
        <CheckCircle2 className="h-3 w-3" />
        Approved
      </span>
    );
  }
  if (status === "denied") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-destructive/40 bg-destructive/10 px-2.5 py-0.5 text-xs font-semibold text-destructive">
        <X className="h-3 w-3" />
        Denied
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/50 bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
      <Clock className="h-3 w-3" />
      Pending Review
    </span>
  );
}
