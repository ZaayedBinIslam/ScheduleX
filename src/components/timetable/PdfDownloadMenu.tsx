"use client";

import { useState } from "react";
import type { Project, Timetable } from "@/lib/fet/types";
import {
  studentResources,
  teacherResources,
} from "@/lib/fet/timetable-utils";
import {
  downloadSectionTimetablePdf,
  downloadTeacherTimetablePdf,
  downloadWholeTimetablePdf,
} from "@/lib/fet/pdf-export";
import { toast } from "@/hooks/use-toast";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Button } from "@/components/ui/button";
import {
  FileDown,
  Layers,
  GraduationCap,
  Users,
  ChevronDown,
  CheckCircle2,
  Loader2,
} from "lucide-react";

interface PdfDownloadMenuProps {
  project?: Project;
  timetable?: Timetable;
  /** Lazy loader used on lightweight list views to fetch full data only on PDF click. */
  loadBundle?: () => Promise<{ project: Project; timetable: Timetable }>;
  isTentative?: boolean;
  isFinalized?: boolean;
  timetableLabel?: string;
  /** Currently active filter on the page, enabling 1-click "Current View PDF" export. */
  currentView?: {
    kind: "teacher" | "student" | "room";
    id: string;
    label: string;
  } | null;
  size?: "sm" | "default";
  variant?: "default" | "outline";
}

export function PdfDownloadMenu({
  project: directProject,
  timetable: directTimetable,
  loadBundle,
  isTentative,
  isFinalized,
  timetableLabel,
  currentView,
  size = "sm",
  variant = "outline",
}: PdfDownloadMenuProps) {
  const [cachedBundle, setCachedBundle] = useState<{
    project: Project;
    timetable: Timetable;
  } | null>(null);
  const [loadingBundle, setLoadingBundle] = useState(false);
  const [pickerKind, setPickerKind] = useState<"teacher" | "student" | null>(
    null
  );
  const [selectedId, setSelectedId] = useState<string>("");

  const activeProject = directProject ?? cachedBundle?.project ?? null;
  const activeTimetable = directTimetable ?? cachedBundle?.timetable ?? null;

  const teachers = activeProject ? teacherResources(activeProject) : [];
  const sections = activeProject ? studentResources(activeProject) : [];

  const ensureBundle = async (): Promise<{
    project: Project;
    timetable: Timetable;
  } | null> => {
    if (activeProject && activeTimetable) {
      return { project: activeProject, timetable: activeTimetable };
    }
    if (!loadBundle) return null;
    setLoadingBundle(true);
    try {
      const loaded = await loadBundle();
      setCachedBundle(loaded);
      return loaded;
    } catch (e) {
      toast({
        title: "Could not load timetable for PDF",
        description: (e as Error).message,
        variant: "destructive",
      });
      return null;
    } finally {
      setLoadingBundle(false);
    }
  };

  const openPicker = async (kind: "teacher" | "student") => {
    const data = await ensureBundle();
    if (!data) return;

    const listTeachers = teacherResources(data.project);
    const listSections = studentResources(data.project);

    if (kind === "teacher") {
      if (listTeachers.length === 0) {
        toast({
          title: "No teachers found",
          description: "This project has no teachers to export.",
        });
        return;
      }
      setSelectedId(
        currentView?.kind === "teacher" && currentView.id
          ? currentView.id
          : listTeachers[0]?.id ?? ""
      );
    } else {
      if (listSections.length === 0) {
        toast({
          title: "No student sections found",
          description: "This project has no classes/sections to export.",
        });
        return;
      }
      setSelectedId(
        currentView?.kind === "student" && currentView.id
          ? currentView.id
          : listSections[0]?.id ?? ""
      );
    }
    setPickerKind(kind);
  };

  const handleDownloadWhole = async () => {
    const data = await ensureBundle();
    if (!data) return;
    downloadWholeTimetablePdf(data.project, data.timetable, {
      isTentative,
      isFinalized,
      timetableLabel,
    });
  };

  const handleConfirmSingle = () => {
    if (!selectedId || !pickerKind || !activeProject || !activeTimetable) return;
    if (pickerKind === "teacher") {
      downloadTeacherTimetablePdf(activeProject, activeTimetable, selectedId, {
        isTentative,
        isFinalized,
        timetableLabel,
      });
    } else {
      downloadSectionTimetablePdf(activeProject, activeTimetable, selectedId, {
        isTentative,
        isFinalized,
        timetableLabel,
      });
    }
    setPickerKind(null);
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant={variant}
            size={size}
            disabled={loadingBundle}
            className="gap-1.5"
          >
            {loadingBundle ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FileDown className="h-3.5 w-3.5" />
            )}
            <span>{loadingBundle ? "Preparing…" : "Download PDF"}</span>
            <ChevronDown className="h-3 w-3 opacity-70" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuLabel className="text-xs text-muted-foreground">
            Export Timetable as PDF
          </DropdownMenuLabel>
          <DropdownMenuSeparator />

          {activeProject &&
            activeTimetable &&
            currentView &&
            (currentView.kind === "teacher" ||
              currentView.kind === "student") &&
            currentView.id && (
              <>
                <DropdownMenuItem
                  onClick={() => {
                    if (currentView.kind === "teacher") {
                      downloadTeacherTimetablePdf(
                        activeProject,
                        activeTimetable,
                        currentView.id,
                        { isTentative, isFinalized, timetableLabel }
                      );
                    } else {
                      downloadSectionTimetablePdf(
                        activeProject,
                        activeTimetable,
                        currentView.id,
                        { isTentative, isFinalized, timetableLabel }
                      );
                    }
                  }}
                  className="gap-2 cursor-pointer font-medium"
                >
                  <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                  <div className="flex flex-col min-w-0">
                    <span className="truncate text-xs">
                      Current{" "}
                      {currentView.kind === "teacher" ? "Teacher" : "Section"}{" "}
                      PDF
                    </span>
                    <span className="truncate text-[10px] text-muted-foreground">
                      {currentView.label}
                    </span>
                  </div>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
              </>
            )}

          <DropdownMenuItem
            onClick={() => void handleDownloadWhole()}
            className="gap-2 cursor-pointer"
          >
            <Layers className="h-4 w-4 text-primary shrink-0" />
            <div className="flex flex-col">
              <span className="text-xs font-medium">Whole Timetable (PDF)</span>
              <span className="text-[10px] text-muted-foreground">
                Master schedule + all sections &amp; teachers
              </span>
            </div>
          </DropdownMenuItem>

          <DropdownMenuItem
            disabled={activeProject ? sections.length === 0 : false}
            onClick={() => void openPicker("student")}
            className="gap-2 cursor-pointer"
          >
            <GraduationCap className="h-4 w-4 text-sky-500 shrink-0" />
            <div className="flex flex-col">
              <span className="text-xs font-medium">
                Single Class / Section (PDF)…
              </span>
              <span className="text-[10px] text-muted-foreground">
                Choose a year, group, or subgroup
              </span>
            </div>
          </DropdownMenuItem>

          <DropdownMenuItem
            disabled={activeProject ? teachers.length === 0 : false}
            onClick={() => void openPicker("teacher")}
            className="gap-2 cursor-pointer"
          >
            <Users className="h-4 w-4 text-emerald-500 shrink-0" />
            <div className="flex flex-col">
              <span className="text-xs font-medium">
                Single Teacher (PDF)…
              </span>
              <span className="text-[10px] text-muted-foreground">
                Choose a teacher by initial or name
              </span>
            </div>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {pickerKind && activeProject && (
        <Dialog
          open={Boolean(pickerKind)}
          onOpenChange={(open) => !open && setPickerKind(null)}
        >
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-base">
                <FileDown className="h-4 w-4 text-primary" />
                {pickerKind === "teacher"
                  ? "Download Teacher Timetable PDF"
                  : "Download Class / Section Timetable PDF"}
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-3 py-2">
              <label className="text-xs font-medium text-muted-foreground">
                {pickerKind === "teacher"
                  ? "Select Teacher (Initial — Name)"
                  : "Select Class / Section"}
              </label>
              <SearchableSelect
                value={selectedId}
                onValueChange={setSelectedId}
                placeholder="Choose…"
                searchPlaceholder={
                  pickerKind === "teacher"
                    ? "Search teacher by initial or name…"
                    : "Search class, group, or section…"
                }
                options={
                  pickerKind === "teacher"
                    ? teachers.map((t) => ({
                        value: t.id,
                        label: t.label,
                        badge: t.initial,
                        keywords: [t.name, t.initial],
                      }))
                    : sections.map((s) => ({
                        value: s.id,
                        label: s.label,
                        badge: s.level,
                        keywords: [s.shortName, s.yearName],
                      }))
                }
              />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setPickerKind(null)}>
                Cancel
              </Button>
              <Button
                onClick={handleConfirmSingle}
                disabled={!selectedId}
                className="gap-1.5"
              >
                <FileDown className="h-4 w-4" />
                Download PDF
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
