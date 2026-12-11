"use client";

import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  deleteGeneratedTimetable,
  fetchGeneratedTimetableDetail,
  fetchGeneratedTimetables,
  updateGeneratedTimetable,
  type GeneratedTimetableItem,
} from "@/lib/api";
import { PdfDownloadMenu } from "@/components/timetable/PdfDownloadMenu";
import { toast } from "@/hooks/use-toast";
import {
  CalendarClock,
  CheckCircle2,
  Sparkles,
  Trash2,
  ExternalLink,
  Loader2,
  AlertTriangle,
  Radio,
  Cpu,
  Clock,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { cn } from "@/lib/utils";
import { useProjectStore } from "@/lib/store";

export function SchedulerTimetablesView({
  timetables: externalTimetables,
  loading: externalLoading,
  onChanged,
}: {
  timetables?: GeneratedTimetableItem[];
  loading?: boolean;
  onChanged?: () => Promise<void> | void;
}) {
  const navigate = useNavigate();
  const isControlled = externalTimetables !== undefined;
  const [localTimetables, setLocalTimetables] = useState<
    GeneratedTimetableItem[]
  >([]);
  const [localLoading, setLocalLoading] = useState(!isControlled);
  const [busyId, setBusyId] = useState<string | null>(null);

  const timetables = isControlled ? externalTimetables : localTimetables;
  const loading = isControlled ? Boolean(externalLoading) : localLoading;

  const load = async () => {
    if (isControlled) {
      await onChanged?.();
      return;
    }
    setLocalLoading(true);
    try {
      const list = await fetchGeneratedTimetables();
      setLocalTimetables(list);
    } catch (e) {
      toast({
        title: "Failed to load timetables",
        description: (e as Error).message,
        variant: "destructive",
      });
    } finally {
      setLocalLoading(false);
    }
  };

  useEffect(() => {
    if (!isControlled) {
      void load();
    }
  }, [isControlled]);

  const handleToggleTentative = async (item: GeneratedTimetableItem) => {
    setBusyId(item.id);
    try {
      const nextFlag = !item.isTentative;
      await updateGeneratedTimetable(item.id, { isTentative: nextFlag });
      if (isControlled) {
        await onChanged?.();
      } else {
        await load();
        await onChanged?.();
      }
      // Refresh store if this project is currently loaded
      if (useProjectStore.getState().project?.id === item.projectId) {
        await useProjectStore.getState().load(item.projectId);
      }
      toast({
        title: nextFlag
          ? "Assigned as Tentative Timetable"
          : "Unpublished Timetable",
        description: nextFlag
          ? `"${item.name}" is now live in Teacher and Student portals.`
          : `"${item.name}" is no longer published to Teacher and Student portals.`,
      });
    } catch (e) {
      toast({
        title: "Could not update tentative status",
        description: (e as Error).message,
        variant: "destructive",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleFinalize = async (item: GeneratedTimetableItem) => {
    setBusyId(item.id);
    try {
      await updateGeneratedTimetable(item.id, { isFinalized: true });
      if (isControlled) {
        await onChanged?.();
      } else {
        await load();
        await onChanged?.();
      }
      if (useProjectStore.getState().project?.id === item.projectId) {
        await useProjectStore.getState().load(item.projectId);
      }
      toast({
        title: "Timetable Finalized",
        description: `"${item.name}" is now finalized. Pending and future change requests are denied.`,
      });
    } catch (e) {
      toast({
        title: "Could not finalize timetable",
        description: (e as Error).message,
        variant: "destructive",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (item: GeneratedTimetableItem) => {
    setBusyId(item.id);
    try {
      await deleteGeneratedTimetable(item.id);
      if (!isControlled) {
        setLocalTimetables((prev) => prev.filter((t) => t.id !== item.id));
      }
      await onChanged?.();
      toast({
        title: "Timetable deleted",
        description: `"${item.name}" was removed.`,
      });
    } catch (e) {
      toast({
        title: "Delete failed",
        description: (e as Error).message,
        variant: "destructive",
      });
    } finally {
      setBusyId(null);
    }
  };

  const activeTentative = timetables.find((t) => t.isTentative);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Generated Timetables</h2>
          <p className="text-sm text-muted-foreground">
            Review every generated timetable run and assign one as the{" "}
            <strong>Tentative Timetable</strong> for Teachers and Students to
            view and request changes.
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

      {/* Active Tentative / Finalized Banner */}
      {activeTentative ? (
        <div
          className={cn(
            "flex flex-wrap items-center justify-between gap-4 rounded-xl border p-4",
            activeTentative.isFinalized
              ? "border-indigo-500/40 bg-indigo-500/10"
              : "border-emerald-500/40 bg-emerald-500/10"
          )}
        >
          <div className="flex items-start gap-3">
            <span
              className={cn(
                "mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white shadow-sm",
                activeTentative.isFinalized ? "bg-indigo-600" : "bg-emerald-500"
              )}
            >
              {activeTentative.isFinalized ? (
                <ShieldCheck className="h-4 w-4" />
              ) : (
                <Radio className="h-4 w-4 animate-pulse" />
              )}
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={cn(
                    "text-xs font-bold uppercase tracking-wider",
                    activeTentative.isFinalized
                      ? "text-indigo-700 dark:text-indigo-300"
                      : "text-emerald-700 dark:text-emerald-300"
                  )}
                >
                  {activeTentative.isFinalized
                    ? "Finalized Official Timetable"
                    : "Active Tentative Timetable"}
                </span>
                {activeTentative.pendingRequestsCount > 0 &&
                  !activeTentative.isFinalized && (
                    <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-bold text-zinc-950">
                      {activeTentative.pendingRequestsCount} pending request(s)
                    </span>
                  )}
              </div>
              <div className="mt-0.5 font-semibold">
                {activeTentative.name}
                {activeTentative.institutionName && (
                  <span className="font-normal text-muted-foreground">
                    {" "}
                    · {activeTentative.institutionName}
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                {activeTentative.isFinalized
                  ? `Finalized${activeTentative.finalizedAt ? ` on ${new Date(activeTentative.finalizedAt).toLocaleString()}` : ""}. Schedule change requests are closed and denied.`
                  : "Teachers and Student Representatives can bind their profile/group and submit change requests."}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!activeTentative.isFinalized && (
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button
                    size="sm"
                    disabled={busyId === activeTentative.id}
                    className="gap-1.5 bg-indigo-600 text-white hover:bg-indigo-700"
                  >
                    {busyId === activeTentative.id ? (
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
                      Finalize &ldquo;{activeTentative.name}&rdquo;?
                    </AlertDialogTitle>
                    <AlertDialogDescription>
                      Finalizing locks this tentative timetable as the official
                      routine.
                      {activeTentative.pendingRequestsCount > 0
                        ? ` All ${activeTentative.pendingRequestsCount} pending change request(s) will be automatically denied, and `
                        : " "}
                      Teachers and Students will no longer be able to submit
                      new change requests.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={() => handleFinalize(activeTentative)}
                      className="bg-indigo-600 text-white hover:bg-indigo-700"
                    >
                      Finalize Timetable
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            )}
            <PdfDownloadMenu
              loadBundle={() => fetchGeneratedTimetableDetail(activeTentative.id)}
              isTentative={!activeTentative.isFinalized}
              isFinalized={activeTentative.isFinalized}
              timetableLabel={activeTentative.name}
            />
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                navigate(`/project/${activeTentative.projectId}/timetable`)
              }
              className="gap-1.5"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Open Editor
            </Button>
          </div>
        </div>
      ) : (
        !loading &&
        timetables.length > 0 && (
          <div className="flex items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
            <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
            <div>
              <span className="font-semibold">
                No Tentative Timetable assigned yet.
              </span>{" "}
              <span className="text-muted-foreground">
                Click <strong>Set as Tentative</strong> on any generated
                timetable below to publish it to Teacher and Student portals.
              </span>
            </div>
          </div>
        )
      )}

      {loading ? (
        <div className="flex h-44 items-center justify-center text-sm text-muted-foreground">
          <Loader2 className="mr-2 h-5 w-5 animate-spin" />
          Loading generated timetables…
        </div>
      ) : timetables.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card/50 py-16 text-center">
          <CalendarClock className="h-10 w-10 text-muted-foreground" />
          <h3 className="mt-3 text-base font-semibold">
            No generated timetables yet
          </h3>
          <p className="mt-1 max-w-md text-sm text-muted-foreground">
            Open a project or import a <code>.fet</code> file, then run the
            timetable generator. Every generated timetable will appear here.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {timetables.map((item) => {
            const isBusy = busyId === item.id;
            return (
              <div
                key={item.id}
                className={cn(
                  "flex flex-col justify-between rounded-xl border bg-card p-5 transition-shadow hover:shadow-md",
                  item.isFinalized
                    ? "border-indigo-500/60 ring-1 ring-indigo-500/30"
                    : item.isTentative
                      ? "border-emerald-500/60 ring-1 ring-emerald-500/30"
                      : "border-border"
                )}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-semibold leading-tight">
                          {item.name}
                        </h3>
                        {item.isFinalized ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-indigo-500/40 bg-indigo-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-indigo-700 dark:text-indigo-300">
                            <ShieldCheck className="h-3 w-3" />
                            Finalized
                          </span>
                        ) : (
                          item.isTentative && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                              <CheckCircle2 className="h-3 w-3" />
                              Tentative
                            </span>
                          )
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        Project: {item.projectName}
                        {item.institutionName ? ` · ${item.institutionName}` : ""}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/50 px-2 py-0.5 text-[10px] font-medium uppercase text-muted-foreground">
                      <Cpu className="h-3 w-3" />
                      {item.engine === "fet" ? "FET CLI" : "Fallback"}
                    </span>
                  </div>

                  <div className="mt-4 grid grid-cols-3 gap-2 text-xs">
                    <div className="rounded-md bg-muted/50 px-2.5 py-1.5">
                      <div className="text-sm font-semibold">
                        {item.scheduledCount}
                      </div>
                      <div className="text-[10px] uppercase text-muted-foreground">
                        Scheduled
                      </div>
                    </div>
                    <div className="rounded-md bg-muted/50 px-2.5 py-1.5">
                      <div className="text-sm font-semibold">
                        {item.unassignedCount}
                      </div>
                      <div className="text-[10px] uppercase text-muted-foreground">
                        Unassigned
                      </div>
                    </div>
                    <div className="rounded-md bg-muted/50 px-2.5 py-1.5">
                      <div className="text-sm font-semibold">
                        {item.pendingRequestsCount}
                      </div>
                      <div className="text-[10px] uppercase text-muted-foreground">
                        Pending Req.
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                  <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                    <Clock className="h-3 w-3" />
                    {new Date(item.createdAt).toLocaleDateString()}{" "}
                    {new Date(item.createdAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {item.isTentative && !item.isFinalized && (
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button
                            size="sm"
                            disabled={isBusy}
                            className="h-8 gap-1.5 bg-indigo-600 text-xs text-white hover:bg-indigo-700"
                          >
                            {isBusy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <ShieldCheck className="h-3.5 w-3.5" />
                            )}
                            Finalize
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>
                              Finalize &ldquo;{item.name}&rdquo;?
                            </AlertDialogTitle>
                            <AlertDialogDescription>
                              Finalizing locks this tentative timetable as the
                              official routine. Any pending change requests will
                              be automatically denied, and new change requests
                              will be blocked.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                            <AlertDialogAction
                              onClick={() => handleFinalize(item)}
                              className="bg-indigo-600 text-white hover:bg-indigo-700"
                            >
                              Finalize Timetable
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    )}

                    <Button
                      size="sm"
                      variant={item.isTentative ? "outline" : "default"}
                      disabled={isBusy}
                      onClick={() => handleToggleTentative(item)}
                      className={cn(
                        "h-8 gap-1.5 text-xs",
                        !item.isTentative &&
                          "bg-emerald-600 text-white hover:bg-emerald-700"
                      )}
                    >
                      {isBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      {item.isTentative
                        ? item.isFinalized
                          ? "Unpublish"
                          : "Unassign Tentative"
                        : "Set as Tentative"}
                    </Button>

                    <PdfDownloadMenu
                      loadBundle={() => fetchGeneratedTimetableDetail(item.id)}
                      isTentative={item.isTentative && !item.isFinalized}
                      isFinalized={item.isFinalized}
                      timetableLabel={item.name}
                    />

                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        navigate(`/project/${item.projectId}/timetable`)
                      }
                      className="h-8 gap-1 px-2.5 text-xs"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      View
                    </Button>

                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <button
                          disabled={isBusy}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                          title="Delete generated timetable"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>
                            Delete this generated timetable?
                          </AlertDialogTitle>
                          <AlertDialogDescription>
                            This will delete &ldquo;{item.name}&rdquo;
                            {item.isTentative
                              ? " and unpublish it from Teacher and Student portals"
                              : ""}
                            . The project setup data itself will not be deleted.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction
                            onClick={() => handleDelete(item)}
                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                          >
                            Delete
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
