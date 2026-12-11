"use client";

import { useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { motion, AnimatePresence } from "framer-motion";
import {
  CalendarClock,
  Sparkles,
  ArrowRight,
  CheckCircle2,
  ShieldCheck,
  Settings,
  GraduationCap,
  BookOpen,
  FileDown,
  Cpu,
  Layers,
  GitPullRequestArrow,
  Upload,
  Lock,
  Move,
  Maximize2,
  X,
  Radio,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ROLE_LABELS, normalizeRole } from "@/lib/roles";

interface ScreenshotItem {
  id: string;
  tabLabel: string;
  badge: string;
  title: string;
  description: string;
  src: string;
  highlights: string[];
}

const SCREENSHOTS: ScreenshotItem[] = [
  {
    id: "timetable-editor",
    tabLabel: "Timetable & PDF Export",
    badge: "Interactive Matrix",
    title: "Conflict-Free Timetable Grid, Activity Locking & Vector PDF Export",
    description:
      "Inspect generated schedules by Teacher, Room, or Student Section. Drag to fine-tune, pin locked periods across regenerations, publish as Tentative, and export crisp A4 PDFs.",
    src: "/screenshots/timetable-editor.png",
    highlights: [
      "Real-time teacher, room & student conflict detection",
      "1-click PDF export: Whole Timetable, Single Section, or Teacher",
      "Pin locked activities before re-running FET",
    ],
  },
  {
    id: "scheduler-studio",
    tabLabel: "Scheduler Studio",
    badge: "Scheduler Role",
    title: "Manage All Generated Timetables & Publish Tentative Schedules",
    description:
      "Every generation run is preserved in the Scheduler Studio. Compare scheduled counts and warnings, then assign one timetable as the live Tentative Timetable for Teachers and Students.",
    src: "/screenshots/scheduler-studio.png",
    highlights: [
      "Lossless .fet XML import & export",
      "Persistent history of all generated timetable runs",
      "Global Tentative Timetable publishing toggle",
    ],
  },
  {
    id: "portal-requests",
    tabLabel: "Teacher & Student Portal",
    badge: "Collaborative Workflow",
    title: "Select by Teacher Initial or Class Section & Drag to Request Changes",
    description:
      "Teachers pick their initial (e.g. AHM) and Student Representatives pick their class/section to view the Tentative Timetable, drag any class period to a new slot, and track approval status.",
    src: "/screenshots/portal-requests.png",
    highlights: [
      "Quick filter by Teacher Initial or Class/Section hierarchy",
      "Green conflict-free slot highlights while dragging",
      "Instant updates once approved by the Scheduler",
    ],
  },
  {
    id: "wizard-setup",
    tabLabel: "9-Step FET Wizard",
    badge: "Guided Configuration",
    title: "Structured Academic Data Input with Live Validation",
    description:
      "Walk step-by-step from Institution and Days/Hours through Teachers, Subjects, Year › Group › Subgroup hierarchies, Rooms, and 35+ FET Time & Space constraints.",
    src: "/screenshots/wizard-setup.png",
    highlights: [
      "Teacher initials & per-teacher workload caps",
      "Automatic roll-up of Year › Group › Subgroup student counts",
      "Step-level validation checks before generation",
    ],
  },
  {
    id: "admin-governance",
    tabLabel: "Admin Governance",
    badge: "Admin Role",
    title: "Centralized User Directory & Role Separation",
    description:
      "Platform Administrators oversee all accounts across Admin, Scheduler, Teacher, and Student roles—adding users, maintaining role assignments, and removing stale accounts.",
    src: "/screenshots/admin-governance.png",
    highlights: [
      "Role distribution metrics & instant search",
      "Provision Admin, Scheduler, Teacher, or Student accounts",
      "Strict server-enforced RBAC across every API route",
    ],
  },
];

const FEATURES = [
  {
    icon: Cpu,
    title: "FET CLI + Built-in Fallback Engine",
    description:
      "Generates real .fet XML and executes the C++ FET solver when installed, or seamlessly falls back to ScheduleX's fast deterministic scheduler.",
    accent: "text-emerald-400 bg-emerald-500/10 border-emerald-500/20",
  },
  {
    icon: ShieldCheck,
    title: "4-Way Role Separation (RBAC)",
    description:
      "Tailored portals and server-enforced permissions for Admins (user governance), Schedulers (data & generation), Teachers, and Student Representatives.",
    accent: "text-violet-400 bg-violet-500/10 border-violet-500/20",
  },
  {
    icon: Radio,
    title: "Tentative Timetable Publishing",
    description:
      "Schedulers review all generated timetable runs and assign one active Tentative Timetable so faculty and class representatives can inspect it immediately.",
    accent: "text-amber-400 bg-amber-500/10 border-amber-500/20",
  },
  {
    icon: GitPullRequestArrow,
    title: "Drag-and-Drop Change Requests",
    description:
      "Teachers select their initial and Students select their section, drag any class period to another slot to request a move or swap, and Schedulers approve or deny with 1 click.",
    accent: "text-sky-400 bg-sky-500/10 border-sky-500/20",
  },
  {
    icon: FileDown,
    title: "Multi-Mode Vector PDF Export",
    description:
      "Download publication-ready landscape A4 PDFs for the Whole Institution Timetable, a Single Class/Section, or an Individual Teacher.",
    accent: "text-rose-400 bg-rose-500/10 border-rose-500/20",
  },
  {
    icon: Upload,
    title: "Lossless .fet Import, Export & Locks",
    description:
      "Import existing university .fet files in seconds, lock settled class slots, regenerate around pinned classes, and export back to .fet or CSV.",
    accent: "text-cyan-400 bg-cyan-500/10 border-cyan-500/20",
  },
];

const ROLES = [
  {
    role: "Admin",
    tag: "Platform Overseer",
    icon: ShieldCheck,
    color: "border-violet-500/30 bg-violet-500/10 text-violet-300",
    points: [
      "View & filter complete directory of all user types",
      "Create new Admin, Scheduler, Teacher, and Student users",
      "Update roles, reset credentials, and delete accounts",
    ],
  },
  {
    role: "Scheduler",
    tag: "Timetable Architect",
    icon: Settings,
    color: "border-amber-500/30 bg-amber-500/10 text-amber-300",
    points: [
      "Input academic data via 9-step wizard & import/export .fet files",
      "Generate timetables, view all runs & assign Tentative Timetable",
      "Approve or deny Teacher & Student change requests with live clash checks",
    ],
  },
  {
    role: "Teacher",
    tag: "Faculty Portal",
    icon: GraduationCap,
    color: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
    points: [
      "View active Tentative Timetable filtered by Teacher Initial",
      "Drag any class period to another period to request a move or swap",
      "Download personal Teacher Timetable or full schedule as PDF",
    ],
  },
  {
    role: "Student",
    tag: "Class Representative",
    icon: BookOpen,
    color: "border-sky-500/30 bg-sky-500/10 text-sky-300",
    points: [
      "Select Class / Section (Year, Group, or Subgroup) schedule",
      "Drag any class period to propose conflict-checked slot changes",
      "See Scheduler-approved changes live & download section PDFs",
    ],
  },
];

export function LandingPage() {
  const { data: session } = useSession();
  const [activeShotIdx, setActiveShotIdx] = useState(0);
  const [lightboxShot, setLightboxShot] = useState<ScreenshotItem | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const activeShot = SCREENSHOTS[activeShotIdx];
  const signedInRole = session?.user
    ? ROLE_LABELS[normalizeRole(session.user.role)]
    : null;

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 selection:bg-emerald-500/30 selection:text-emerald-200 font-sans overflow-x-hidden">
      {/* Ambient background glow meshes matching /login and /register */}
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute -top-[25%] -left-[15%] h-[55%] w-[55%] rounded-full bg-emerald-500/10 blur-[140px]" />
        <div className="absolute top-[20%] -right-[15%] h-[50%] w-[50%] rounded-full bg-sky-600/12 blur-[140px]" />
        <div className="absolute -bottom-[25%] left-[20%] h-[50%] w-[50%] rounded-full bg-violet-600/10 blur-[150px]" />
      </div>

      {/* Top Navigation */}
      <header className="sticky top-0 z-40 border-b border-zinc-800/80 bg-zinc-950/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
          <Link
            href="/"
            className="flex items-center gap-2.5 text-lg font-bold tracking-tight"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-zinc-950 shadow-lg shadow-white/10">
              <CalendarClock className="h-5 w-5" />
            </span>
            <span>ScheduleX</span>
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-zinc-400">
            <a
              href="#screenshots"
              className="hover:text-white transition-colors"
            >
              Screenshots
            </a>
            <a href="#features" className="hover:text-white transition-colors">
              Features
            </a>
            <a href="#roles" className="hover:text-white transition-colors">
              Roles & Workflow
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            {session?.user ? (
              <Link
                href="/"
                className="inline-flex h-9 items-center gap-2 rounded-xl bg-white px-4 text-xs font-semibold text-zinc-950 shadow hover:bg-zinc-200 transition-colors"
              >
                <span>Open {signedInRole} Portal</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="inline-flex h-9 items-center rounded-xl border border-zinc-800 bg-zinc-900/70 px-4 text-xs font-semibold text-zinc-200 hover:bg-zinc-800 transition-colors"
                >
                  Sign In
                </Link>
                <Link
                  href="/register"
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-white px-4 text-xs font-semibold text-zinc-950 shadow-lg shadow-white/10 hover:bg-zinc-200 transition-colors"
                >
                  <span>Get Started</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative mx-auto max-w-7xl px-4 pt-16 pb-20 sm:px-6 lg:pt-24">
        <div className="grid items-center gap-12 lg:grid-cols-12">
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-7 space-y-6"
          >
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-1.5 text-xs font-semibold text-emerald-300">
              <Sparkles className="h-3.5 w-3.5" />
              <span>FET-Powered University Timetable & Role Collaboration Suite</span>
            </div>

            <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl xl:text-6xl leading-[1.08]">
              Automate University Timetables.{" "}
              <span className="bg-gradient-to-r from-emerald-400 via-sky-400 to-violet-400 bg-clip-text text-transparent">
                Collaborate Across Every Role.
              </span>
            </h1>

            <p className="max-w-2xl text-base sm:text-lg text-zinc-400 leading-relaxed">
              Build clash-free schedules with the{" "}
              <strong className="text-zinc-200">FET constraint engine</strong>,
              publish a{" "}
              <strong className="text-zinc-200">Tentative Timetable</strong>,
              let Teachers and Student Representatives propose period moves via
              drag-and-drop, and export publication-grade{" "}
              <strong className="text-zinc-200">PDF timetables</strong> in one
              click.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              {session?.user ? (
                <Link
                  href="/"
                  className="inline-flex h-12 items-center gap-2 rounded-xl bg-white px-6 text-sm font-bold text-zinc-950 shadow-xl shadow-white/10 hover:bg-zinc-200 transition-all"
                >
                  <span>Go to {signedInRole} Portal</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              ) : (
                <>
                  <Link
                    href="/register"
                    className="inline-flex h-12 items-center gap-2 rounded-xl bg-white px-6 text-sm font-bold text-zinc-950 shadow-xl shadow-white/10 hover:bg-zinc-200 transition-all"
                  >
                    <span>Start Scheduling Free</span>
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <Link
                    href="/login"
                    className="inline-flex h-12 items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900/70 px-6 text-sm font-semibold text-zinc-200 hover:bg-zinc-800 transition-all"
                  >
                    <span>Sign In to Portal</span>
                  </Link>
                </>
              )}
              <a
                href="#screenshots"
                className="inline-flex h-12 items-center gap-2 rounded-xl px-4 text-sm font-medium text-zinc-400 hover:text-white transition-colors"
              >
                Explore Screenshots ↓
              </a>
            </div>

            {/* Quick metrics bar */}
            <div className="grid grid-cols-3 gap-4 border-t border-zinc-800/80 pt-6 max-w-lg">
              <div>
                <div className="text-2xl font-extrabold text-white">4 Roles</div>
                <div className="text-xs text-zinc-500">
                  Admin · Scheduler · Teacher · Student
                </div>
              </div>
              <div>
                <div className="text-2xl font-extrabold text-emerald-400">
                  35+ Rules
                </div>
                <div className="text-xs text-zinc-500">
                  Time & Space FET Constraints
                </div>
              </div>
              <div>
                <div className="text-2xl font-extrabold text-sky-400">
                  PDF & .fet
                </div>
                <div className="text-xs text-zinc-500">
                  Whole, Section & Teacher Exports
                </div>
              </div>
            </div>
          </motion.div>

          {/* Animated Conflict-Free Interactive Simulator Card */}
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.8, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-5"
          >
            <div className="relative rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6 backdrop-blur-xl shadow-2xl">
              <div className="flex items-center justify-between border-b border-zinc-800 pb-4 mb-4">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-500/80" />
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-500/80" />
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-500/80" />
                  <span className="ml-2 text-xs font-semibold tracking-wide text-zinc-400">
                    Tentative Live Matrix · AHM
                  </span>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[10px] font-bold text-emerald-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Tentative Published
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2.5 text-xs">
                <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 text-center pb-1">
                  Monday
                </div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 text-center pb-1">
                  Tuesday
                </div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 text-center pb-1">
                  Wednesday
                </div>

                <motion.div
                  animate={{ y: [0, -3, 0] }}
                  transition={{ repeat: Infinity, duration: 4, ease: "easeInOut" }}
                  className="rounded-xl border-l-4 border-l-sky-400 border border-zinc-800 bg-sky-500/10 p-3"
                >
                  <div className="font-bold text-sky-300">Algorithms</div>
                  <div className="text-[10px] text-zinc-400 mt-0.5">
                    AHM · Group 1A
                  </div>
                  <div className="text-[10px] text-zinc-500">Room 101 · 2h</div>
                </motion.div>

                <div className="rounded-xl border border-dashed border-emerald-500/50 bg-emerald-500/10 p-3 flex flex-col items-center justify-center text-center">
                  <Move className="h-3.5 w-3.5 text-emerald-400 mb-1" />
                  <span className="text-[10px] font-semibold text-emerald-300">
                    Conflict-Free Drop
                  </span>
                </div>

                <div className="rounded-xl border-l-4 border-l-violet-400 border border-zinc-800 bg-violet-500/10 p-3">
                  <div className="font-bold text-violet-300">Prog. Lab</div>
                  <div className="text-[10px] text-zinc-400 mt-0.5">
                    AHM · 1A.1
                  </div>
                  <div className="text-[10px] text-zinc-500">Lab A · 2h</div>
                </div>

                <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/50 p-3 text-center text-[10px] text-zinc-600 flex items-center justify-center">
                  10:00 Free
                </div>

                <motion.div
                  animate={{ y: [0, 3, 0] }}
                  transition={{
                    repeat: Infinity,
                    duration: 4.5,
                    ease: "easeInOut",
                  }}
                  className="rounded-xl border-l-4 border-l-emerald-400 border border-zinc-800 bg-emerald-500/10 p-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-emerald-300">
                      Data Struct.
                    </span>
                    <Lock className="h-3 w-3 text-emerald-400" />
                  </div>
                  <div className="text-[10px] text-zinc-400 mt-0.5">
                    PK · Group 1B
                  </div>
                  <div className="text-[10px] text-zinc-500">Room 102 · 1h</div>
                </motion.div>

                <div className="rounded-xl border-l-4 border-l-amber-400 border border-zinc-800 bg-amber-500/10 p-3">
                  <div className="font-bold text-amber-300">Physics</div>
                  <div className="text-[10px] text-zinc-400 mt-0.5">
                    MS · Group 1B
                  </div>
                  <div className="text-[10px] text-zinc-500">Room 101 · 2h</div>
                </div>
              </div>

              {/* Request approval toast preview */}
              <div className="mt-4 flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950/90 px-3.5 py-2.5 text-xs">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>
                    <strong>AHM</strong> requested{" "}
                    <span className="text-zinc-400">Mon 08:00 → Tue 08:00</span>
                  </span>
                </div>
                <span className="rounded-md bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                  0 Clashes
                </span>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Software Screenshots Showcase */}
      <section
        id="screenshots"
        className="border-t border-zinc-800/80 bg-zinc-900/30 py-20"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="text-center max-w-3xl mx-auto space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/30 bg-sky-500/10 px-3 py-1 text-xs font-semibold text-sky-300">
              <Layers className="h-3.5 w-3.5" />
              Inside ScheduleX
            </span>
            <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
              Tour the Complete Timetabling Platform
            </h2>
            <p className="text-sm sm:text-base text-zinc-400">
              Switch between live software views below—from the Scheduler Studio
              and 9-step FET wizard to Teacher/Student drag-request portals and
              Admin user governance.
            </p>
          </div>

          {/* Screenshot Selector Tabs */}
          <div className="mt-8 flex flex-wrap items-center justify-center gap-2">
            {SCREENSHOTS.map((shot, idx) => (
              <button
                key={shot.id}
                onClick={() => setActiveShotIdx(idx)}
                className={cn(
                  "rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold transition-all cursor-pointer",
                  idx === activeShotIdx
                    ? "bg-white text-zinc-950 shadow-lg shadow-white/10"
                    : "border border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                )}
              >
                {shot.tabLabel}
              </button>
            ))}
          </div>

          {/* Active Screenshot Frame + Details */}
          <AnimatePresence mode="wait">
            <motion.div
              key={activeShot.id}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.35 }}
              className="mt-8 grid items-center gap-8 lg:grid-cols-12"
            >
              {/* Browser Window Mockup with Real Software Screenshot */}
              <div className="lg:col-span-8">
                <div className="group relative overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950 shadow-2xl">
                  {/* Browser Top Bar */}
                  <div className="flex items-center justify-between border-b border-zinc-800 bg-zinc-900/90 px-4 py-2.5">
                    <div className="flex items-center gap-1.5">
                      <span className="h-3 w-3 rounded-full bg-zinc-700" />
                      <span className="h-3 w-3 rounded-full bg-zinc-700" />
                      <span className="h-3 w-3 rounded-full bg-zinc-700" />
                    </div>
                    <div className="rounded-md border border-zinc-800 bg-zinc-950 px-3 py-0.5 text-[11px] font-mono text-zinc-400">
                      schedulex.university.edu · {activeShot.tabLabel}
                    </div>
                    <button
                      onClick={() => setLightboxShot(activeShot)}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-zinc-400 hover:bg-zinc-800 hover:text-white transition-colors"
                      title="Expand full screenshot"
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Expand</span>
                    </button>
                  </div>

                  {/* Screenshot Image */}
                  <div
                    onClick={() => setLightboxShot(activeShot)}
                    className="relative aspect-[16/10] w-full cursor-zoom-in bg-zinc-900 overflow-hidden"
                  >
                    {!failedImages[activeShot.id] ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={activeShot.src}
                        alt={activeShot.title}
                        onError={() =>
                          setFailedImages((prev) => ({
                            ...prev,
                            [activeShot.id]: true,
                          }))
                        }
                        className="h-full w-full object-cover object-top transition-transform duration-500 group-hover:scale-[1.01]"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-8 text-center text-zinc-400">
                        <CalendarClock className="h-10 w-10 text-emerald-400" />
                        <div className="text-base font-bold text-zinc-200">
                          {activeShot.title}
                        </div>
                        <p className="max-w-md text-xs text-zinc-500">
                          {activeShot.description}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Caption & Bullet Highlights */}
              <div className="lg:col-span-4 space-y-5">
                <span className="inline-flex items-center rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
                  {activeShot.badge}
                </span>
                <h3 className="text-2xl font-bold leading-snug">
                  {activeShot.title}
                </h3>
                <p className="text-sm text-zinc-400 leading-relaxed">
                  {activeShot.description}
                </p>
                <ul className="space-y-2.5 pt-1">
                  {activeShot.highlights.map((h, i) => (
                    <li
                      key={i}
                      className="flex items-start gap-2.5 text-sm text-zinc-300"
                    >
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
      </section>

      {/* Feature List Grid */}
      <section id="features" className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
        <div className="text-center max-w-3xl mx-auto space-y-3">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
            <Sparkles className="h-3.5 w-3.5" />
            Core Capabilities
          </span>
          <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
            Everything Required for Academic Scheduling
          </h2>
          <p className="text-sm sm:text-base text-zinc-400">
            Designed specifically for university departments with multi-level
            student groups, shared labs, strict faculty availability, and
            collaborative review cycles.
          </p>
        </div>

        <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feat) => (
            <div
              key={feat.title}
              className="rounded-2xl border border-zinc-800/90 bg-zinc-900/40 p-6 backdrop-blur-sm transition-colors hover:border-zinc-700"
            >
              <div
                className={cn(
                  "flex h-11 w-11 items-center justify-center rounded-xl border",
                  feat.accent
                )}
              >
                <feat.icon className="h-5 w-5" />
              </div>
              <h3 className="mt-4 text-lg font-bold text-zinc-100">
                {feat.title}
              </h3>
              <p className="mt-2 text-sm text-zinc-400 leading-relaxed">
                {feat.description}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Role Separation Section */}
      <section
        id="roles"
        className="border-t border-zinc-800/80 bg-zinc-900/30 py-20"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="text-center max-w-3xl mx-auto space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-500/30 bg-violet-500/10 px-3 py-1 text-xs font-semibold text-violet-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              Role-Based Portals
            </span>
            <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
              Dedicated Experience for Every Stakeholder
            </h2>
            <p className="text-sm sm:text-base text-zinc-400">
              Clean separation of duties ensures only Schedulers modify master
              constraints while Teachers and Student Representatives propose
              conflict-checked adjustments seamlessly.
            </p>
          </div>

          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {ROLES.map((item) => (
              <div
                key={item.role}
                className="flex flex-col rounded-2xl border border-zinc-800 bg-zinc-950/80 p-6"
              >
                <div className="flex items-center justify-between">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold",
                      item.color
                    )}
                  >
                    <item.icon className="h-3.5 w-3.5" />
                    {item.role}
                  </span>
                  <span className="text-[11px] font-medium text-zinc-500">
                    {item.tag}
                  </span>
                </div>

                <ul className="mt-5 space-y-3 text-xs text-zinc-300 leading-relaxed">
                  {item.points.map((pt, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-500" />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Bottom CTA */}
      <section className="mx-auto max-w-5xl px-4 py-20 sm:px-6">
        <div className="relative overflow-hidden rounded-3xl border border-zinc-800 bg-gradient-to-br from-zinc-900 via-zinc-950 to-zinc-900 p-8 sm:p-14 text-center">
          <div className="absolute -top-24 left-1/2 -translate-x-1/2 h-48 w-96 rounded-full bg-emerald-500/15 blur-3xl pointer-events-none" />
          <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
            Ready to Generate Your Next Semester&apos;s Timetable?
          </h2>
          <p className="mt-3 max-w-xl mx-auto text-sm sm:text-base text-zinc-400">
            Sign in or create an account as an Admin, Scheduler, Teacher, or
            Student Representative to experience the full workflow.
          </p>
          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <Link
              href={session?.user ? "/" : "/register"}
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-white px-6 text-sm font-bold text-zinc-950 shadow-lg hover:bg-zinc-200 transition-colors"
            >
              <span>
                {session?.user ? `Return to ${signedInRole} Portal` : "Create Account"}
              </span>
              <ArrowRight className="h-4 w-4" />
            </Link>
            {!session?.user && (
              <Link
                href="/login"
                className="inline-flex h-11 items-center rounded-xl border border-zinc-700 bg-zinc-900 px-6 text-sm font-semibold text-zinc-200 hover:bg-zinc-800 transition-colors"
              >
                Sign In
              </Link>
            )}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-zinc-800/80 bg-zinc-950 py-8 text-xs text-zinc-500">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 sm:flex-row sm:px-6">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-zinc-300" />
            <span className="font-semibold text-zinc-300">ScheduleX</span>
            <span>— FET-Powered University Timetable Generator</span>
          </div>
          <div className="flex items-center gap-5">
            <a href="#screenshots" className="hover:text-zinc-300">
              Screenshots
            </a>
            <a href="#features" className="hover:text-zinc-300">
              Features
            </a>
            <a href="#roles" className="hover:text-zinc-300">
              Roles
            </a>
            <Link href="/login" className="hover:text-zinc-300">
              Sign In
            </Link>
            <Link href="/register" className="hover:text-zinc-300">
              Register
            </Link>
          </div>
        </div>
      </footer>

      {/* Lightbox Modal for Screenshot Zoom */}
      {lightboxShot && (
        <div
          onClick={() => setLightboxShot(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-6xl w-full overflow-hidden rounded-2xl border border-zinc-700 bg-zinc-950 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
              <div>
                <div className="text-sm font-bold text-white">
                  {lightboxShot.title}
                </div>
                <div className="text-xs text-zinc-400">
                  {lightboxShot.tabLabel}
                </div>
              </div>
              <button
                onClick={() => setLightboxShot(null)}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={lightboxShot.src}
              alt={lightboxShot.title}
              className="max-h-[80vh] w-full object-contain bg-zinc-900"
            />
          </div>
        </div>
      )}
    </div>
  );
}
