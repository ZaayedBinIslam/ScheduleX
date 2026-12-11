"use client";

import { Link, useLocation } from "react-router-dom";
import { useSession, signOut } from "next-auth/react";
import { useEffect, useState } from "react";
import { useProjectStore } from "@/lib/store";
import { fetchChangeRequests } from "@/lib/api";
import { normalizeRole, ROLE_LABELS, type UserRole } from "@/lib/roles";
import {
  CalendarClock,
  Github,
  Home,
  Save,
  Loader2,
  CheckCircle2,
  Wifi,
  WifiOff,
  LogOut,
  Layers,
  GitPullRequestArrow,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";

const ROLE_CHIP_CLASS: Record<UserRole, string> = {
  admin:
    "border-violet-300 bg-violet-50 text-violet-700 dark:border-violet-700 dark:bg-violet-950 dark:text-violet-300",
  scheduler:
    "border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-300",
  teacher:
    "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
  student:
    "border-sky-300 bg-sky-50 text-sky-700 dark:border-sky-700 dark:bg-sky-950 dark:text-sky-300",
};

export function Layout({ children }: { children: React.ReactNode }) {
  const { data: session } = useSession();
  const role = normalizeRole(session?.user?.role);
  const isScheduler = role === "scheduler";

  const location = useLocation();
  const dirty = useProjectStore((s) => s.dirty);
  const saving = useProjectStore((s) => s.saving);
  const save = useProjectStore((s) => s.save);
  const project = useProjectStore((s) => s.project);
  const fetAvailable = useProjectStore((s) => s.fetAvailable);
  const error = useProjectStore((s) => s.error);

  const [pendingReqCount, setPendingReqCount] = useState(0);

  useEffect(() => {
    if (!isScheduler) return;
    let mounted = true;
    fetchChangeRequests()
      .then((reqs) => {
        if (mounted) {
          setPendingReqCount(
            reqs.filter((r) => r.status === "pending").length
          );
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [isScheduler, location.pathname]);

  // Save with Cmd/Ctrl+S for schedulers
  useEffect(() => {
    if (!isScheduler) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "s") {
        e.preventDefault();
        if (dirty && project && !saving) save();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isScheduler, dirty, project, saving, save]);

  // Autosave
  useEffect(() => {
    if (!isScheduler || !dirty || !project || saving) return;
    const t = setTimeout(() => save(), 1200);
    return () => clearTimeout(t);
  }, [isScheduler, dirty, project, saving, save]);

  useEffect(() => {
    if (!isScheduler) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!dirty) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isScheduler, dirty]);

  const inProject = isScheduler && location.pathname.startsWith("/project/");

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <header className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/70">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-3 px-4">
          <Link
            to="/"
            className="flex items-center gap-2 font-semibold tracking-tight"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <CalendarClock className="h-4 w-4" />
            </span>
            <span className="hidden sm:inline">ScheduleX</span>
          </Link>

          {/* Role indicator pill */}
          <span
            className={cn(
              "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
              ROLE_CHIP_CLASS[role]
            )}
          >
            {ROLE_LABELS[role]}
          </span>

          {inProject && project && (
            <>
              <span className="text-muted-foreground">/</span>
              <span className="truncate font-medium max-w-[26vw]">
                {project.name || "Untitled"}
              </span>
              <span className="hidden md:inline text-[10px] uppercase tracking-wide text-muted-foreground">
                {saving ? "saving…" : dirty ? "unsaved" : "saved"}
              </span>
            </>
          )}

          {/* Scheduler quick nav */}
          {isScheduler && !inProject && (
            <nav className="hidden md:flex items-center gap-1 ml-2">
              <Link
                to="/"
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors",
                  location.pathname === "/"
                    ? "bg-accent text-foreground"
                    : "text-muted-foreground hover:bg-accent/60 hover:text-foreground"
                )}
              >
                <Home className="h-3.5 w-3.5" />
                Projects
              </Link>
              <Link
                to="/timetables"
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors",
                  location.pathname === "/timetables"
                    ? "bg-accent text-foreground"
                    : "text-muted-foreground hover:bg-accent/60 hover:text-foreground"
                )}
              >
                <Layers className="h-3.5 w-3.5" />
                All Timetables
              </Link>
              <Link
                to="/requests"
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors",
                  location.pathname === "/requests"
                    ? "bg-accent text-foreground"
                    : "text-muted-foreground hover:bg-accent/60 hover:text-foreground"
                )}
              >
                <GitPullRequestArrow className="h-3.5 w-3.5" />
                Change Requests
                {pendingReqCount > 0 && (
                  <span className="rounded-full bg-amber-500 px-1.5 py-0.2 text-[10px] font-bold text-zinc-950">
                    {pendingReqCount}
                  </span>
                )}
              </Link>
            </nav>
          )}

          <div className="ml-auto flex items-center gap-2">
            {session?.user?.name && (
              <span className="hidden lg:inline text-xs text-muted-foreground truncate max-w-[160px]">
                {session.user.name}
              </span>
            )}
            {isScheduler && <FetBadge available={fetAvailable} />}
            {inProject && (
              <button
                onClick={() => {
                  if (dirty && project && !saving) save();
                }}
                disabled={!dirty || saving}
                title={
                  dirty
                    ? "Save now (⌘/Ctrl+S) — changes also save automatically"
                    : "All changes saved"
                }
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-sm font-medium transition-colors",
                  dirty
                    ? "bg-primary text-primary-foreground hover:bg-primary/90"
                    : "bg-muted text-muted-foreground cursor-not-allowed"
                )}
              >
                {saving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : dirty ? (
                  <Save className="h-3.5 w-3.5" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                )}
                <span className="hidden sm:inline">
                  {saving ? "Saving" : dirty ? "Save" : "Saved"}
                </span>
              </button>
            )}
            {inProject && (
              <Link
                to="/"
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border px-3 text-sm font-medium hover:bg-accent"
              >
                <Home className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Dashboard</span>
              </Link>
            )}
            <a
              href="/welcome"
              className="hidden sm:inline-flex h-8 items-center gap-1.5 rounded-md border border-border px-2.5 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground"
              title="View ScheduleX Landing Page"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Landing
            </a>
            <button
              onClick={() => signOut({ callbackUrl: "/" })}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border px-3 text-sm font-medium hover:bg-destructive hover:text-destructive-foreground transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Log Out</span>
            </button>
          </div>
        </div>
        {isScheduler && error && (
          <div className="border-t border-destructive/30 bg-destructive/10 px-4 py-1.5 text-xs text-destructive">
            {error}
          </div>
        )}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="mt-auto border-t border-border bg-muted/30">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-4 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-3.5 w-3.5" />
            <span>
              ScheduleX — powered by{" "}
              <a
                href="https://lalescu.ro/liviu/fet/"
                target="_blank"
                rel="noreferrer"
                className="font-medium underline-offset-2 hover:underline"
              >
                FET (Free Timetabling Software)
              </a>
            </span>
          </div>
          <div className="flex items-center gap-3">
            <a
              href="/welcome"
              className="hover:text-foreground hover:underline"
            >
              Product Overview
            </a>
            <a
              href="https://lalescu.ro/liviu/fet/doc/en/instructions.html"
              target="_blank"
              rel="noreferrer"
              className="hover:text-foreground hover:underline"
            >
              FET Docs
            </a>
            <span className="inline-flex items-center gap-1">
              <Github className="h-3 w-3" /> Next.js · Prisma · Tailwind v4
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}

function FetBadge({ available }: { available: boolean | null }) {
  if (available === null) return null;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium",
        available
          ? "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
          : "border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-300"
      )}
      title={
        available
          ? "FET CLI detected — real engine will be used."
          : "FET CLI not detected — internal fallback scheduler will be used."
      }
    >
      {available ? (
        <>
          <Wifi className="h-3 w-3" /> FET
        </>
      ) : (
        <>
          <WifiOff className="h-3 w-3" /> Fallback
        </>
      )}
    </span>
  );
}
