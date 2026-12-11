"use client";

import { useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  ChevronRight,
  Maximize2,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ROLE_LABELS, normalizeRole } from "@/lib/roles";

interface TourItem {
  id: string;
  index: string;
  label: string;
  tag: string;
  title: string;
  summary: string;
  quote: string;
  roleOwner: string;
  src: string;
  ctaText: string;
}

const PLATFORM_TOUR: TourItem[] = [
  {
    id: "timetable-editor",
    index: "01",
    label: "Timetable & PDF Export",
    tag: "INTERACTIVE MATRIX",
    title: "Conflict-checked grid with slot locking & vector PDF output",
    summary:
      "Inspect schedules by Teacher, Room, or Student Section. Drag activities to fine-tune, lock settled classes before re-running FET, and download A4 PDFs.",
    quote:
      "Export the whole university booklet, a single student section, or an individual teacher's schedule as a crisp landscape PDF in one click.",
    roleOwner: "Scheduler · Teacher · Student",
    src: "/screenshots/timetable-editor.png",
    ctaText: "Explore Timetable Matrix",
  },
  {
    id: "scheduler-studio",
    index: "02",
    label: "Scheduler Studio",
    tag: "TENTATIVE PUBLISHING",
    title: "Version every generation run & assign one Tentative Timetable",
    summary:
      "Compare scheduled counts, unassigned items, and engine logs across runs, then publish one active Tentative Timetable to faculty and student portals.",
    quote:
      "Every FET or fallback generation run is archived automatically so schedulers can switch tentative drafts without losing prior runs.",
    roleOwner: "Scheduler Role",
    src: "/screenshots/scheduler-studio.png",
    ctaText: "Explore Scheduler Studio",
  },
  {
    id: "portal-requests",
    index: "03",
    label: "Teacher & Student Portal",
    tag: "DRAG-TO-REQUEST",
    title: "Filter by Teacher Initial or Class Section & drag to request moves",
    summary:
      "Teachers select their initial (AHM, PK, DR) and Student Representatives select their section (1A, 1B) to propose conflict-checked period moves or swaps.",
    quote:
      "Valid conflict-free target slots highlight in green during drag. Once approved by the Scheduler, changes reflect immediately across portals.",
    roleOwner: "Teacher & Student Roles",
    src: "/screenshots/portal-requests.png",
    ctaText: "Explore Role Portals",
  },
  {
    id: "wizard-setup",
    index: "04",
    label: "9-Step FET Wizard",
    tag: "DATA & CONSTRAINTS",
    title: "Guided setup for teachers, hierarchies, rooms & 35+ rules",
    summary:
      "Input institution hours, teacher initials and daily workload limits, Year › Group › Subgroup trees, room capacities, and time/space constraints.",
    quote:
      "Import existing .fet XML datasets losslessly or build from scratch with live per-step validation before invoking the solver.",
    roleOwner: "Scheduler Role",
    src: "/screenshots/wizard-setup.png",
    ctaText: "Explore 9-Step Wizard",
  },
  {
    id: "admin-governance",
    index: "05",
    label: "Admin Governance",
    tag: "USER OVERSEER",
    title: "Centralized directory for Admin, Scheduler, Teacher & Student accounts",
    summary:
      "Maintain the platform user list with role filtering, instant search, new user provisioning, role reassignment, and account removal.",
    quote:
      "Strict role separation keeps administrative oversight distinct from schedule authoring and faculty/student review portals.",
    roleOwner: "Admin Role",
    src: "/screenshots/admin-governance.png",
    ctaText: "Explore Admin Portal",
  },
];

const HERO_SLIDES = [
  {
    title: "Tentative Publishing",
    desc: "Generate candidate runs and assign one live Tentative Timetable for faculty and students.",
  },
  {
    title: "Drag-and-Drop Requests",
    desc: "Teachers pick their initial and drag any class period to propose a clash-checked move.",
  },
  {
    title: "4-Role Separation",
    desc: "Dedicated permissions for Admin overseers, Schedulers, Teachers, and Class Representatives.",
  },
  {
    title: "Vector PDF Booklets",
    desc: "Download the whole timetable, a single section, or a teacher schedule in landscape A4.",
  },
];

const MODULE_TILES = [
  { name: "FET CLI Solver", sub: "Native C++ Engine", tint: "bg-[#F6F6F4]" },
  { name: "Admin Role", sub: "User Governance", tint: "bg-[#F6F6F4]" },
  { name: "Scheduler Role", sub: "Wizard & Tentative", tint: "bg-[#E6F4FE]" },
  { name: "Teacher Portal", sub: "Filter by Initial", tint: "bg-[#E6F4FE]" },
  { name: "Student Portal", sub: "Class / Section View", tint: "bg-[#F6F6F4]" },
  { name: "Drag Requests", sub: "Approve or Deny", tint: "bg-[#DCFCE7]" },
  { name: "Whole PDF", sub: "Master Booklet", tint: "bg-[#F6F6F4]" },
  { name: "Section PDF", sub: "Group & Subgroup", tint: "bg-[#F6F6F4]" },
  { name: "Teacher PDF", sub: "Individual Grid", tint: "bg-[#DCFCE7]" },
  { name: ".fet Interop", sub: "XML Import / Export", tint: "bg-[#F6F6F4]" },
  { name: "Slot Locking", sub: "Pin & Regenerate", tint: "bg-[#F6F6F4]" },
  { name: "35+ Rules", sub: "Time & Space Caps", tint: "bg-[#E6F4FE]" },
];

const FEATURE_TABS = [
  {
    id: "rbac",
    label: "Role separation",
    heading: "Clean separation of duties from setup to approval.",
    lead: "Every account signs into a purpose-built workspace—preventing accidental edits to master constraints while keeping schedule review collaborative.",
    leftLabel: "ROLE ARCHITECTURE",
    leftTitle: "Admin · Scheduler · Teacher · Student",
    leftBody:
      "Admins maintain the user directory and provision roles. Schedulers own projects, .fet files, generation runs, and request approvals. Teachers and Student Representatives inspect the tentative schedule and submit period change proposals.",
    greenHeader: "Collaborative Tentative Workflow",
    greenQuote:
      "“Teachers select their schedule by initial—like AHM or PK—and drag a lecture to an open period. Schedulers immediately see a live 0-clash verification badge and approve in one click.”",
    metricA: "4 Roles",
    metricALabel: "Server-enforced RBAC",
    metricB: "Live Sync",
    metricBLabel: "Instant portal updates",
  },
  {
    id: "engine",
    label: "FET solver & locks",
    heading: "Constraint-driven scheduling that respects every limit.",
    lead: "Emit lossless .fet XML to run the native FET CLI engine or ScheduleX's deterministic fallback solver with live elapsed timers.",
    leftLabel: "SOLVER PIPELINE",
    leftTitle: "35+ Time & Space Constraints",
    leftBody:
      "Enforce teacher unavailable slots, max daily hours, max weekly gaps, room capacities, building rules, and hierarchical Year › Group › Subgroup student sets without manual spreadsheet checking.",
    greenHeader: "Incremental Slot Locking",
    greenQuote:
      "“Pin settled lectures or lab sessions directly on the timetable matrix. When you regenerate, locked periods hold their exact day, hour, and room while everything else reschedules around them.”",
    metricA: "35+",
    metricALabel: "Supported constraint types",
    metricB: "0 Clashes",
    metricBLabel: "Automatic room & faculty checks",
  },
  {
    id: "requests",
    label: "Change requests",
    heading: "Turn schedule adjustment emails into structured approvals.",
    lead: "Faculty and class representatives test moves directly on the tentative grid before sending a request to the Scheduler.",
    leftLabel: "DRAG & DROP PROPOSALS",
    leftTitle: "Real-Time Slot Clash Preview",
    leftBody:
      "While dragging a class card, conflict-free periods illuminate in green while occupied or clashing slots highlight in amber. Requesters can attach a note explaining room or timing preferences.",
    greenHeader: "One-Click Scheduler Resolution",
    greenQuote:
      "“Every incoming request is evaluated against the live tentative timetable. Approving a move or swap mutates the published schedule atomically so teachers and students see the update right away.”",
    metricA: "Move / Swap",
    metricALabel: "Empty slot or class exchange",
    metricB: "1 Click",
    metricBLabel: "Approve or deny with notes",
  },
  {
    id: "exports",
    label: "PDF & .fet exports",
    heading: "Publication-ready timetables in PDF, .fet XML, and CSV.",
    lead: "Generate clean landscape A4 documents tailored for department noticeboards, faculty binders, or individual class sections.",
    leftLabel: "DOCUMENT ENGINE",
    leftTitle: "Three Vector PDF Modes",
    leftBody:
      "Export the Whole Timetable (master overview plus dedicated pages for every section and teacher), a Single Class / Section PDF, or a Single Teacher PDF—complete with subject color tinting and room labels.",
    greenHeader: "Lossless Academic Portability",
    greenQuote:
      "“Round-trip existing desktop FET files into the web wizard, publish tentative drafts online for faculty review, and export back to .fet XML, CSV, or printable A4 PDFs anytime.”",
    metricA: "3 Modes",
    metricALabel: "Whole · Section · Teacher PDF",
    metricB: "A4 Vector",
    metricBLabel: "Crisp selectable typography",
  },
];

export function LandingPage() {
  const { data: session } = useSession();
  const [heroSlide, setHeroSlide] = useState(0);
  const [tourIdx, setTourIdx] = useState(0);
  const [featureIdx, setFeatureIdx] = useState(0);
  const [lightbox, setLightbox] = useState<TourItem | null>(null);

  const activeTour = PLATFORM_TOUR[tourIdx];
  const activeFeature = FEATURE_TABS[featureIdx];
  const signedInRole = session?.user
    ? ROLE_LABELS[normalizeRole(session.user.role)]
    : null;

  return (
    <div className="min-h-screen bg-white text-[#0A0A0A] font-sans antialiased selection:bg-[#00E560]/30 selection:text-[#0A0A0A]">
      {/* Top Navigation Bar — Clean White Editorial Header */}
      <header className="sticky top-0 z-40 border-b border-neutral-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-[1240px] items-center justify-between px-5 sm:px-8">
          <div className="flex items-center gap-10">
            <Link
              href="/"
              className="flex items-center gap-2 text-[15px] font-semibold tracking-[-0.02em] text-[#0A0A0A]"
            >
              <span className="flex h-6 w-6 items-center justify-center bg-[#0A0A0A] text-white">
                <CalendarClock className="h-3.5 w-3.5" />
              </span>
              <span>ScheduleX</span>
            </Link>

            <nav className="hidden md:flex items-center gap-6 text-[13px] text-neutral-600">
              <a
                href="#platform"
                className="hover:text-[#0A0A0A] transition-colors"
              >
                Platform
              </a>
              <a
                href="#screenshots"
                className="hover:text-[#0A0A0A] transition-colors"
              >
                Screenshots
              </a>
              <a
                href="#features"
                className="hover:text-[#0A0A0A] transition-colors"
              >
                Features
              </a>
              <a
                href="#roles"
                className="hover:text-[#0A0A0A] transition-colors"
              >
                Roles
              </a>
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <a
              href="https://lalescu.ro/liviu/fet/doc/en/instructions.html"
              target="_blank"
              rel="noreferrer"
              className="hidden sm:inline-flex items-center px-3 py-1.5 text-[13px] text-neutral-600 hover:text-[#0A0A0A]"
            >
              FET Docs
            </a>
            {session?.user ? (
              <Link
                href="/"
                className="inline-flex h-8 items-center gap-2 bg-[#0A0A0A] px-4 text-xs font-medium text-white hover:bg-neutral-800 transition-colors"
              >
                <span>Open {signedInRole} Portal</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="inline-flex h-8 items-center border border-neutral-200 bg-[#F7F7F5] px-3.5 text-xs font-medium text-[#0A0A0A] hover:bg-neutral-200/70 transition-colors"
                >
                  Log in
                </Link>
                <Link
                  href="/register"
                  className="inline-flex h-8 items-center bg-[#0A0A0A] px-4 text-xs font-medium text-white hover:bg-neutral-800 transition-colors"
                >
                  Get started
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Main Architectural Rail Container */}
      <div className="mx-auto max-w-[1240px] border-x border-neutral-200">
        {/* SECTION 1: HERO + ISOMETRIC ARCHITECTURAL GRAPHIC + MODULE BENTO TILES */}
        <section id="platform" className="relative bg-white pt-12 sm:pt-16">
          <div className="px-5 sm:px-10">
            <h1 className="max-w-3xl text-[42px] sm:text-[58px] lg:text-[66px] font-normal tracking-[-0.04em] leading-[1.02] text-[#0A0A0A]">
              Conflict-free scheduling
              <br />
              is built on ScheduleX
            </h1>

            <p className="mt-5 max-w-md text-[15px] leading-[1.55] text-neutral-600">
              ScheduleX brings the FET solver, role-separated portals, and
              one-click PDF publishing together to power modern university
              departments.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-2.5">
              <Link
                href={session?.user ? "/" : "/register"}
                className="inline-flex h-10 items-center justify-between gap-6 bg-[#0A0A0A] px-4 text-xs font-medium text-white hover:bg-neutral-800 transition-colors"
              >
                <span>
                  {session?.user
                    ? `Open ${signedInRole} Portal`
                    : "Start scheduling"}
                </span>
                <ChevronRight className="h-3.5 w-3.5" />
              </Link>
              <a
                href="#screenshots"
                className="inline-flex h-10 items-center justify-between gap-6 border border-neutral-300 bg-white px-4 text-xs font-medium text-[#0A0A0A] hover:bg-neutral-50 transition-colors"
              >
                <span>Tour live screenshots</span>
                <ChevronRight className="h-3.5 w-3.5 text-neutral-500" />
              </a>
            </div>
          </div>

          {/* Isometric Solver Visual + Interactive Switcher Card */}
          <div className="relative mt-8 border-t border-neutral-200 bg-[#FAFAFA] overflow-hidden">
            <div className="relative h-[300px] sm:h-[360px] w-full">
              {/* Architectural Isometric SVG Canvas inspired by Baseten */}
              <svg
                viewBox="0 0 1200 380"
                className="h-full w-full object-cover"
                preserveAspectRatio="xMidYMid slice"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="isoGreenTop" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#34D399" />
                    <stop offset="100%" stopColor="#10B981" />
                  </linearGradient>
                  <linearGradient id="isoGreenLeft" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#059669" />
                    <stop offset="100%" stopColor="#047857" />
                  </linearGradient>
                  <linearGradient id="isoGreenRight" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#10B981" />
                    <stop offset="100%" stopColor="#059669" />
                  </linearGradient>
                </defs>

                {/* Pastel isometric floor tiles */}
                <polygon
                  points="80,260 320,140 540,250 300,370"
                  fill="#E0F2FE"
                  opacity="0.75"
                />
                <polygon
                  points="320,140 560,20 780,130 540,250"
                  fill="#F3E8FF"
                  opacity="0.75"
                />
                <polygon
                  points="540,250 780,130 1020,250 780,370"
                  fill="#DCFCE7"
                  opacity="0.8"
                />
                <polygon
                  points="780,130 1000,20 1200,120 980,230"
                  fill="#FCE7F3"
                  opacity="0.7"
                />
                <polygon
                  points="920,210 1120,110 1240,170 1040,270"
                  fill="#FEF3C7"
                  opacity="0.75"
                />

                {/* Crisp isometric grid lines */}
                <g stroke="#D4D4D8" strokeWidth="1">
                  <line x1="0" y1="300" x2="600" y2="0" />
                  <line x1="160" y1="380" x2="920" y2="0" />
                  <line x1="440" y1="380" x2="1200" y2="0" />
                  <line x1="720" y1="380" x2="1200" y2="140" />
                  <line x1="180" y1="0" x2="940" y2="380" />
                  <line x1="460" y1="0" x2="1200" y2="370" />
                  <line x1="740" y1="0" x2="1200" y2="230" />
                  <line x1="0" y1="50" x2="660" y2="380" />
                </g>

                {/* Block 1: Left Isometric Block (Wizard & Constraints) */}
                <g transform="translate(270, 95)">
                  <polygon
                    points="0,45 90,0 165,38 75,83"
                    fill="url(#isoGreenTop)"
                  />
                  <polygon
                    points="0,45 75,83 75,148 0,110"
                    fill="url(#isoGreenLeft)"
                  />
                  <polygon
                    points="75,83 165,38 165,103 75,148"
                    fill="url(#isoGreenRight)"
                  />
                  <text
                    x="86"
                    y="104"
                    fill="#FFFFFF"
                    fontSize="11"
                    fontFamily="monospace"
                    fontWeight="bold"
                    transform="skewY(-26)"
                  >
                    35+ RULES
                  </text>
                  <text
                    x="86"
                    y="120"
                    fill="#D1FAE5"
                    fontSize="9"
                    fontFamily="monospace"
                    transform="skewY(-26)"
                  >
                    FET XML
                  </text>
                </g>

                {/* Block 2: Center Tall Tower (Tentative Timetable Core) */}
                <g transform="translate(475, 58)">
                  <polygon
                    points="0,52 115,0 205,45 90,97"
                    fill="url(#isoGreenTop)"
                  />
                  <polygon
                    points="0,52 90,97 90,235 0,190"
                    fill="url(#isoGreenLeft)"
                  />
                  <polygon
                    points="90,97 205,45 205,183 90,235"
                    fill="url(#isoGreenRight)"
                  />
                  <text
                    x="104"
                    y="148"
                    fill="#FFFFFF"
                    fontSize="13"
                    fontFamily="monospace"
                    fontWeight="bold"
                    transform="skewY(-24)"
                  >
                    0 CLASHES
                  </text>
                  <text
                    x="104"
                    y="167"
                    fill="#ECFDF5"
                    fontSize="10"
                    fontFamily="monospace"
                    transform="skewY(-24)"
                  >
                    TENTATIVE LIVE
                  </text>
                  <text
                    x="104"
                    y="185"
                    fill="#A7F3D0"
                    fontSize="9"
                    fontFamily="monospace"
                    transform="skewY(-24)"
                  >
                    100% SCHEDULED
                  </text>
                </g>

                {/* Block 3: Upper Right Block (Role Portals) */}
                <g transform="translate(690, 28)">
                  <polygon
                    points="0,42 105,0 175,35 70,77"
                    fill="url(#isoGreenTop)"
                  />
                  <polygon
                    points="0,42 70,77 70,132 0,97"
                    fill="url(#isoGreenLeft)"
                  />
                  <polygon
                    points="70,77 175,35 175,90 70,132"
                    fill="url(#isoGreenRight)"
                  />
                  <text
                    x="82"
                    y="98"
                    fill="#FFFFFF"
                    fontSize="11"
                    fontFamily="monospace"
                    fontWeight="bold"
                    transform="skewY(-22)"
                  >
                    4 PORTALS
                  </text>
                </g>

                {/* Block 4: Lower Right Block (Vector PDF Export) */}
                <g transform="translate(715, 165)">
                  <polygon
                    points="0,42 115,0 180,32 65,74"
                    fill="url(#isoGreenTop)"
                  />
                  <polygon
                    points="0,42 65,74 65,124 0,92"
                    fill="url(#isoGreenLeft)"
                  />
                  <polygon
                    points="65,74 180,32 180,82 65,124"
                    fill="url(#isoGreenRight)"
                  />
                  <text
                    x="76"
                    y="94"
                    fill="#FFFFFF"
                    fontSize="11"
                    fontFamily="monospace"
                    fontWeight="bold"
                    transform="skewY(-20)"
                  >
                    A4 PDF
                  </text>
                </g>
              </svg>

              {/* Floating Bottom-Left Numbered Spec Card (just like Baseten's 1-2-3-4 card) */}
              <div className="absolute bottom-4 left-4 sm:bottom-6 sm:left-8 max-w-[290px] border border-neutral-200 bg-white p-4 shadow-sm">
                <div className="flex items-center gap-1.5 mb-2.5">
                  {HERO_SLIDES.map((_, idx) => (
                    <button
                      key={idx}
                      onClick={() => setHeroSlide(idx)}
                      className={cn(
                        "flex h-5 w-5 items-center justify-center text-[10px] font-mono transition-colors cursor-pointer",
                        heroSlide === idx
                          ? "bg-[#0A0A0A] text-white font-bold"
                          : "bg-neutral-100 text-neutral-500 hover:bg-neutral-200"
                      )}
                    >
                      {idx + 1}
                    </button>
                  ))}
                </div>
                <div className="text-xs font-semibold text-[#0A0A0A]">
                  {HERO_SLIDES[heroSlide].title}
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-neutral-600">
                  {HERO_SLIDES[heroSlide].desc}
                </p>
              </div>
            </div>

            {/* 6-Column Sharp Architectural Capability Grid (matching Baseten's pastel/neutral logo bento grid) */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-px border-t border-neutral-200 bg-neutral-200">
              {MODULE_TILES.map((tile) => (
                <div
                  key={tile.name}
                  className={cn(
                    "flex flex-col justify-center px-4 py-5 transition-colors hover:bg-white",
                    tile.tint
                  )}
                >
                  <div className="text-[13px] font-semibold tracking-[-0.01em] text-[#0A0A0A]">
                    {tile.name}
                  </div>
                  <div className="mt-0.5 text-[11px] font-mono text-neutral-500">
                    {tile.sub}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* SECTION 2: EDITORIAL MANIFESTO STATEMENT */}
        <section className="border-t border-neutral-200 bg-white px-5 py-20 sm:px-10 sm:py-28">
          <p className="max-w-5xl text-[24px] sm:text-[32px] lg:text-[36px] font-normal tracking-[-0.028em] leading-[1.26] text-[#0A0A0A] indent-12 sm:indent-28">
            Scale beyond manual spreadsheets with scheduling that is durable:
            constraints you control, tentative drafts faculty can inspect, and
            drag-and-drop period adjustments approved in one click. Engineered
            on the open FET solver for real university structures.
          </p>
        </section>

        {/* SECTION 3: OUR PLATFORM / LIVE SOFTWARE SCREENSHOTS SHOWCASE */}
        <section
          id="screenshots"
          className="border-t border-neutral-200 bg-[#F7F7F5] px-5 py-16 sm:px-10 sm:py-20"
        >
          <div className="mb-8">
            <span className="inline-block bg-[#0A0A0A] px-2 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-white">
              PLATFORM VIEWS
            </span>
            <h2 className="mt-3 text-3xl sm:text-[40px] font-normal tracking-[-0.03em] text-[#0A0A0A]">
              Built for every academic workflow
            </h2>
          </div>

          {/* Architectural Showcase Canvas */}
          <div className="relative border border-neutral-200 bg-gradient-to-br from-[#DCFCE7]/60 via-[#F0FDF4]/40 to-[#F5F3FF]/60 p-4 sm:p-6">
            <div className="grid gap-5 md:grid-cols-12 items-start">
              {/* Top-Left / Left Index Selector Card (Baseten style) */}
              <div className="md:col-span-3 border border-neutral-200 bg-white shadow-sm">
                {PLATFORM_TOUR.map((item, idx) => {
                  const active = idx === tourIdx;
                  return (
                    <button
                      key={item.id}
                      onClick={() => setTourIdx(idx)}
                      className={cn(
                        "flex w-full items-center justify-between border-b border-neutral-200 px-3.5 py-3 text-left text-xs transition-colors last:border-b-0 cursor-pointer",
                        active
                          ? "bg-white font-semibold text-[#0A0A0A]"
                          : "bg-neutral-50/60 text-neutral-500 hover:bg-white hover:text-[#0A0A0A]"
                      )}
                    >
                      <span className="truncate pr-2">{item.label}</span>
                      {active ? (
                        <span className="h-2.5 w-2.5 shrink-0 bg-[#00C853]" />
                      ) : (
                        <span className="font-mono text-[10px] text-neutral-400">
                          {item.index}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Center Real White-Mode Software Screenshot */}
              <div className="md:col-span-6">
                <div className="group border border-neutral-300 bg-white shadow-lg overflow-hidden">
                  <div className="flex items-center justify-between border-b border-neutral-200 bg-[#F7F7F5] px-3 py-2">
                    <div className="flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-neutral-300" />
                      <span className="h-2 w-2 rounded-full bg-neutral-300" />
                      <span className="h-2 w-2 rounded-full bg-neutral-300" />
                      <span className="ml-2 font-mono text-[10px] text-neutral-500">
                        {activeTour.label}
                      </span>
                    </div>
                    <button
                      onClick={() => setLightbox(activeTour)}
                      className="inline-flex items-center gap-1 font-mono text-[10px] text-neutral-600 hover:text-[#0A0A0A] cursor-pointer"
                    >
                      <Maximize2 className="h-3 w-3" />
                      <span>EXPAND</span>
                    </button>
                  </div>
                  <div
                    onClick={() => setLightbox(activeTour)}
                    className="relative aspect-[16/10] w-full cursor-zoom-in bg-white overflow-hidden"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={activeTour.src}
                      alt={activeTour.title}
                      className="h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.01]"
                    />
                  </div>
                </div>
              </div>

              {/* Right Floating White Spec Card with Black CTA Bar */}
              <div className="md:col-span-3 flex flex-col justify-between border border-neutral-200 bg-white shadow-sm">
                <div className="p-5">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 bg-[#00C853]" />
                    <span className="font-mono text-[10px] uppercase tracking-wider text-neutral-500">
                      {activeTour.tag}
                    </span>
                  </div>
                  <h3 className="mt-3 text-base font-semibold leading-snug text-[#0A0A0A]">
                    {activeTour.title}
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-neutral-600">
                    {activeTour.summary}
                  </p>

                  <div className="mt-5 border-t border-neutral-200 pt-4">
                    <div className="font-mono text-[10px] uppercase tracking-wider text-neutral-400">
                      WORKFLOW HIGHLIGHT
                    </div>
                    <div className="mt-1 text-xs font-semibold text-[#0A0A0A]">
                      {activeTour.roleOwner}
                    </div>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-neutral-600">
                      &ldquo;{activeTour.quote}&rdquo;
                    </p>
                  </div>
                </div>

                <Link
                  href={session?.user ? "/" : "/login"}
                  className="flex items-center justify-between bg-[#0A0A0A] px-4 py-3 text-xs font-medium text-white hover:bg-neutral-800 transition-colors"
                >
                  <span>{activeTour.ctaText}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 4: ASYMMETRIC FEATURES + GREEN HIGHLIGHT CARD + 3-CARD ROLE GRID */}
        <section
          id="features"
          className="border-t border-neutral-200 bg-white px-5 py-16 sm:px-10 sm:py-24"
        >
          <div className="grid gap-10 md:grid-cols-12">
            {/* Left Sticky Feature Rail */}
            <div className="md:col-span-3">
              <span className="inline-block bg-[#0A0A0A] px-2 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-white">
                FEATURES
              </span>
              <div className="mt-6 border-t border-neutral-200">
                {FEATURE_TABS.map((tab, idx) => {
                  const active = idx === featureIdx;
                  return (
                    <button
                      key={tab.id}
                      onClick={() => setFeatureIdx(idx)}
                      className={cn(
                        "flex w-full items-center justify-between border-b border-neutral-200 py-3 text-left text-xs transition-colors cursor-pointer",
                        active
                          ? "font-semibold text-[#0A0A0A]"
                          : "text-neutral-500 hover:text-[#0A0A0A]"
                      )}
                    >
                      <span>{tab.label}</span>
                      {active && (
                        <span className="h-1.5 w-1.5 rounded-full bg-[#0A0A0A]" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right Feature Content + 2-Up Contrast Cards + 3-Up Role Cards */}
            <div className="md:col-span-9">
              <h2 className="max-w-xl text-3xl sm:text-[40px] font-normal tracking-[-0.03em] leading-[1.1] text-[#0A0A0A]">
                {activeFeature.heading}
              </h2>
              <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-neutral-600">
                {activeFeature.lead}
              </p>

              {/* Two Side-by-Side Architectural Cards (Light Stone + Signature Green) */}
              <div className="mt-8 grid gap-4 md:grid-cols-2">
                <div className="flex min-h-[270px] flex-col justify-between border border-neutral-200 bg-[#F7F7F5] p-6 sm:p-7">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] uppercase tracking-wider text-neutral-500">
                      {activeFeature.leftLabel}
                    </span>
                    <ArrowUpRight className="h-4 w-4 text-neutral-400" />
                  </div>

                  <div className="my-6 border-l-2 border-[#0A0A0A] pl-4">
                    <div className="text-lg font-semibold tracking-[-0.02em] text-[#0A0A0A]">
                      {activeFeature.leftTitle}
                    </div>
                  </div>

                  <p className="text-xs leading-relaxed text-neutral-600">
                    {activeFeature.leftBody}
                  </p>
                </div>

                <div className="flex min-h-[270px] flex-col justify-between bg-[#00E560] p-6 sm:p-7 text-[#0A0A0A]">
                  <div className="flex items-center justify-between border-b border-black/15 pb-3 text-xs font-medium">
                    <span>{activeFeature.greenHeader}</span>
                    <span className="font-mono text-[10px] uppercase">
                      VERIFIED
                    </span>
                  </div>

                  <p className="my-5 text-[15px] sm:text-base font-normal leading-snug tracking-[-0.01em]">
                    {activeFeature.greenQuote}
                  </p>

                  <div className="grid grid-cols-2 gap-4 border-t border-black/15 pt-3">
                    <div>
                      <div className="text-xl font-semibold tracking-tight">
                        {activeFeature.metricA}
                      </div>
                      <div className="text-[11px] text-black/75">
                        {activeFeature.metricALabel}
                      </div>
                    </div>
                    <div>
                      <div className="text-xl font-semibold tracking-tight">
                        {activeFeature.metricB}
                      </div>
                      <div className="text-[11px] text-black/75">
                        {activeFeature.metricBLabel}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* 4 Role Separation Cards Row */}
              <div id="roles" className="mt-10">
                <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-neutral-500">
                  [ ROLE SEPARATION & CAPABILITIES ]
                </div>
                <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <RoleSpecCard
                    badge="01 · ADMIN"
                    accent="bg-violet-100 text-violet-900"
                    title="Platform Overseer"
                    desc="Views all user lists across roles, provisions new accounts, updates roles, and deletes inactive users."
                  />
                  <RoleSpecCard
                    badge="02 · SCHEDULER"
                    accent="bg-amber-100 text-amber-900"
                    title="Schedule Architect"
                    desc="Inputs wizard data, imports/exports .fet files, generates runs, sets Tentative Timetable, and approves requests."
                  />
                  <RoleSpecCard
                    badge="03 · TEACHER"
                    accent="bg-emerald-100 text-emerald-900"
                    title="Initial-Based Portal"
                    desc="Selects personal schedule by Teacher Initial, drags any class period to request a change, and downloads PDFs."
                  />
                  <RoleSpecCard
                    badge="04 · STUDENT"
                    accent="bg-sky-100 text-sky-900"
                    title="Class Representative"
                    desc="Selects Class / Section tentative schedule, drags periods to propose moves, and views approved changes live."
                  />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 5: CENTERED CTA + ARCHITECTURAL STEP PROGRESSION + 3 BIG METRICS */}
        <section className="border-t border-neutral-200 bg-[#FAFAFA] pt-16 sm:pt-20">
          <div className="px-5 text-center">
            <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-neutral-500">
              [ GET STARTED ]
            </div>
            <h2 className="mt-3 text-3xl sm:text-[42px] font-normal tracking-[-0.035em] leading-[1.08] text-[#0A0A0A]">
              Built for universities.
              <br />
              Ready to schedule.
            </h2>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
              <Link
                href={session?.user ? "/" : "/register"}
                className="inline-flex h-10 items-center gap-5 bg-[#0A0A0A] px-4 text-xs font-medium text-white hover:bg-neutral-800 transition-colors"
              >
                <span>
                  {session?.user
                    ? `Open ${signedInRole} Portal`
                    : "Create account"}
                </span>
                <ChevronRight className="h-3.5 w-3.5" />
              </Link>
              {!session?.user && (
                <Link
                  href="/login"
                  className="inline-flex h-10 items-center gap-5 border border-neutral-300 bg-white px-4 text-xs font-medium text-[#0A0A0A] hover:bg-neutral-100 transition-colors"
                >
                  <span>Sign in to portal</span>
                  <ChevronRight className="h-3.5 w-3.5 text-neutral-500" />
                </Link>
              )}
            </div>
          </div>

          {/* Isometric Domino Progression SVG (matching Baseten's pre-footer visual) */}
          <div className="mx-auto mt-10 max-w-4xl px-6">
            <svg
              viewBox="0 0 900 150"
              className="w-full h-28 sm:h-36"
              aria-hidden="true"
            >
              {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => {
                const x = 70 + i * 78;
                const opacity = 0.14 + i * 0.095;
                const isSolid = i >= 6;
                return (
                  <g key={i} transform={`translate(${x}, 24)`}>
                    <polygon
                      points="0,12 16,4 62,74 46,82"
                      fill={isSolid ? "#0A0A0A" : "#10B981"}
                      fillOpacity={isSolid ? 0.92 : opacity}
                    />
                    <polygon
                      points="46,82 62,74 62,92 46,100"
                      fill={isSolid ? "#52525B" : "#059669"}
                      fillOpacity={isSolid ? 0.9 : opacity}
                    />
                    <polygon
                      points="0,12 46,82 46,100 0,30"
                      fill={isSolid ? "#D4F7E2" : "#DCFCE7"}
                      stroke={isSolid ? "#0A0A0A" : "#A7F3D0"}
                      strokeWidth="0.8"
                    />
                  </g>
                );
              })}
            </svg>
          </div>

          {/* 3 Architectural Metric Columns */}
          <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-neutral-200 border-t border-neutral-200 bg-white">
            <div className="px-8 py-8">
              <div className="font-mono text-[10px] text-neutral-400">01</div>
              <div className="mt-6 text-3xl sm:text-4xl font-normal tracking-[-0.03em] text-[#0A0A0A]">
                35+
              </div>
              <div className="mt-1 font-mono text-[10px] uppercase tracking-wider text-neutral-500">
                FET TIME & SPACE CONSTRAINTS
              </div>
            </div>
            <div className="px-8 py-8">
              <div className="font-mono text-[10px] text-neutral-400">02</div>
              <div className="mt-6 text-3xl sm:text-4xl font-normal tracking-[-0.03em] text-[#0A0A0A]">
                4 Roles
              </div>
              <div className="mt-1 font-mono text-[10px] uppercase tracking-wider text-neutral-500">
                ADMIN · SCHEDULER · TEACHER · STUDENT
              </div>
            </div>
            <div className="px-8 py-8">
              <div className="font-mono text-[10px] text-neutral-400">03</div>
              <div className="mt-6 text-3xl sm:text-4xl font-normal tracking-[-0.03em] text-[#0A0A0A]">
                3 Modes
              </div>
              <div className="mt-1 font-mono text-[10px] uppercase tracking-wider text-neutral-500">
                WHOLE · SECTION · TEACHER PDF EXPORT
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* SECTION 6: HIGH-CONTRAST BLACK ARCHITECTURAL FOOTER + GIANT WORDMARK */}
      <footer className="bg-[#0A0A0A] text-white">
        <div className="mx-auto max-w-[1240px] px-5 pt-14 pb-8 sm:px-10">
          <div className="grid grid-cols-2 gap-8 sm:grid-cols-4">
            <div className="border-t-2 border-white pt-3">
              <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-neutral-400">
                PLATFORM
              </div>
              <ul className="mt-4 space-y-2.5 text-xs text-neutral-300">
                <li>
                  <a href="#platform" className="hover:text-white">
                    Overview
                  </a>
                </li>
                <li>
                  <a href="#screenshots" className="hover:text-white">
                    Software Screenshots
                  </a>
                </li>
                <li>
                  <a href="#features" className="hover:text-white">
                    Constraint Solver
                  </a>
                </li>
                <li>
                  <a href="#roles" className="hover:text-white">
                    Role Separation
                  </a>
                </li>
              </ul>
            </div>

            <div className="border-t-2 border-white pt-3">
              <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-neutral-400">
                ROLE PORTALS
              </div>
              <ul className="mt-4 space-y-2.5 text-xs text-neutral-300">
                <li>Admin User Directory</li>
                <li>Scheduler Studio</li>
                <li>Teacher Initial Portal</li>
                <li>Student Section Portal</li>
              </ul>
            </div>

            <div className="border-t-2 border-white pt-3">
              <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-neutral-400">
                EXPORTS & ENGINE
              </div>
              <ul className="mt-4 space-y-2.5 text-xs text-neutral-300">
                <li>Whole Timetable PDF</li>
                <li>Section & Teacher PDFs</li>
                <li>Lossless .fet XML</li>
                <li>
                  <a
                    href="https://lalescu.ro/liviu/fet/"
                    target="_blank"
                    rel="noreferrer"
                    className="hover:text-white"
                  >
                    FET Official Engine ↗
                  </a>
                </li>
              </ul>
            </div>

            <div className="border-t-2 border-white pt-3">
              <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-neutral-400">
                ACCESS
              </div>
              <ul className="mt-4 space-y-2.5 text-xs text-neutral-300">
                <li>
                  <Link href="/login" className="hover:text-white">
                    Sign In
                  </Link>
                </li>
                <li>
                  <Link href="/register" className="hover:text-white">
                    Create Account
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-14 flex flex-wrap items-center justify-between gap-4 border-t border-neutral-800 pt-4 font-mono text-[10px] uppercase tracking-wider text-neutral-400">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-[#00E560]" />
              <span>ALL SCHEDULING ENGINES OPERATIONAL</span>
            </div>
            <div>POWERED BY FET · NEXT.JS · PRISMA</div>
          </div>

          {/* Giant Full-Width Edge-to-Edge Wordmark matching Baseten */}
          <div className="mt-4 select-none overflow-hidden border-b border-neutral-800 pb-3">
            <svg
              viewBox="0 0 1000 175"
              className="block h-auto w-full"
              aria-label="ScheduleX"
            >
              <text
                x="0"
                y="152"
                textLength="1000"
                lengthAdjust="spacing"
                fill="#FFFFFF"
                fontFamily="var(--font-geist-sans), system-ui, sans-serif"
                fontSize="188"
                fontWeight="600"
                letterSpacing="-6"
              >
                schedulex
              </text>
            </svg>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-500">
            <span>UNIVERSITY TIMETABLE GENERATOR & COLLABORATION PLATFORM</span>
            <span>© {new Date().getFullYear()} ScheduleX</span>
          </div>
        </div>
      </footer>

      {/* Full Screenshot Lightbox */}
      {lightbox && (
        <div
          onClick={() => setLightbox(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-6xl w-full border border-neutral-300 bg-white shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between border-b border-neutral-200 bg-[#F7F7F5] px-4 py-3">
              <div>
                <div className="text-sm font-semibold text-[#0A0A0A]">
                  {lightbox.title}
                </div>
                <div className="font-mono text-[11px] text-neutral-500">
                  {lightbox.label} · {lightbox.roleOwner}
                </div>
              </div>
              <button
                onClick={() => setLightbox(null)}
                className="flex h-8 w-8 items-center justify-center border border-neutral-300 bg-white text-neutral-600 hover:bg-neutral-100 hover:text-[#0A0A0A] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={lightbox.src}
              alt={lightbox.title}
              className="max-h-[82vh] w-full object-contain bg-neutral-100"
            />
          </div>
        </div>
      )}
    </div>
  );
}

function RoleSpecCard({
  badge,
  accent,
  title,
  desc,
}: {
  badge: string;
  accent: string;
  title: string;
  desc: string;
}) {
  return (
    <div className="flex flex-col justify-between border border-neutral-200 bg-[#F7F7F5] p-5">
      <div>
        <span
          className={cn(
            "inline-block px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider",
            accent
          )}
        >
          {badge}
        </span>
        <h3 className="mt-4 text-sm font-semibold text-[#0A0A0A]">{title}</h3>
        <p className="mt-1.5 text-xs leading-relaxed text-neutral-600">
          {desc}
        </p>
      </div>
    </div>
  );
}
