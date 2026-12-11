import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import type { Project, Timetable, TimetableEntry } from "./types";
import {
  buildMatrix,
  studentResources,
  subjectColor,
  teacherResources,
} from "./timetable-utils";

export interface PdfExportOptions {
  isTentative?: boolean;
  isFinalized?: boolean;
  timetableLabel?: string;
}

function hexToPastelRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) || 100;
  const g = parseInt(clean.slice(2, 4), 16) || 116;
  const b = parseInt(clean.slice(4, 6), 16) || 139;
  // Blend 16% subject color with 84% white for crisp black text legibility
  return [
    Math.round(r * 0.16 + 255 * 0.84),
    Math.round(g * 0.16 + 255 * 0.84),
    Math.round(b * 0.16 + 255 * 0.84),
  ];
}

function safeFileSlug(input: string): string {
  return (
    input
      .replace(/[^a-z0-9_-]+/gi, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 64) || "timetable"
  );
}

function drawPageHeader(
  doc: jsPDF,
  params: {
    institution: string;
    projectTitle: string;
    subtitle: string;
    isTentative?: boolean;
    isFinalized?: boolean;
    generatedAt?: string;
  }
) {
  const pageWidth = doc.internal.pageSize.getWidth();

  // Dark zinc banner matching ScheduleX theme
  doc.setFillColor(24, 24, 27); // zinc-900
  doc.roundedRect(12, 10, pageWidth - 24, 22, 2.5, 2.5, "F");

  // Brand pill
  doc.setFillColor(16, 185, 129); // emerald-500 accent dot
  doc.circle(19, 17.5, 2, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text(
    params.institution || params.projectTitle || "ScheduleX Timetable",
    24,
    19
  );

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(212, 212, 216); // zinc-300
  doc.text(params.subtitle, 24, 26.5);

  // Right status badge & date
  const badgeText = params.isFinalized
    ? "FINALIZED TIMETABLE"
    : params.isTentative
      ? "TENTATIVE TIMETABLE"
      : "GENERATED TIMETABLE";
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  const badgeWidth = doc.getTextWidth(badgeText) + 8;
  const badgeX = pageWidth - 16 - badgeWidth;

  if (params.isFinalized) {
    doc.setFillColor(16, 185, 129); // emerald-500
    doc.setTextColor(24, 24, 27);
  } else if (params.isTentative) {
    doc.setFillColor(245, 158, 11); // amber-500
    doc.setTextColor(24, 24, 27);
  } else {
    doc.setFillColor(16, 185, 129); // emerald-500
    doc.setTextColor(24, 24, 27);
  }
  doc.roundedRect(badgeX, 13.5, badgeWidth, 6.5, 1.5, 1.5, "F");
  doc.text(badgeText, badgeX + 4, 18);

  if (params.generatedAt) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(161, 161, 170);
    const ts = `Updated: ${new Date(params.generatedAt).toLocaleString()}`;
    doc.text(ts, pageWidth - 16, 26.5, { align: "right" });
  }
}

function addPageFooters(doc: jsPDF, title: string) {
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(113, 113, 122);
    doc.text(
      `ScheduleX — ${title}`,
      12,
      pageHeight - 6
    );
    doc.text(
      `Page ${i} of ${totalPages}`,
      pageWidth - 12,
      pageHeight - 6,
      { align: "right" }
    );
  }
}

function renderResourceMatrixTable(
  doc: jsPDF,
  project: Project,
  entries: TimetableEntry[],
  filter: { kind: "teacher" | "student" | "room"; id: string },
  teacherInitialLookup: Map<string, string>
) {
  const matrix = buildMatrix(project, entries, filter);
  const { days, hours } = matrix;

  // Map every (hourIdx, dayIdx) slot to cell text & subject color
  const cellTexts: string[][] = hours.map(() => days.map(() => ""));
  const cellColors: ([number, number, number] | null)[][] = hours.map(() =>
    days.map(() => null)
  );

  for (const e of matrix.filtered) {
    const di = days.indexOf(e.day);
    const hi = hours.indexOf(e.hour);
    if (di < 0 || hi < 0) continue;

    const teacherCodes = e.teacherIds
      .map((tid) => teacherInitialLookup.get(tid))
      .filter(Boolean);
    const teacherLine =
      filter.kind === "teacher"
        ? ""
        : teacherCodes.length > 0
          ? `${teacherCodes.join(", ")} (${e.teacherNames.join(", ")})`
          : e.teacherNames.join(", ");

    const studentLine =
      filter.kind === "student" ? "" : e.studentNames.join(", ");
    const roomLine = e.room ? `Room: ${e.room}` : "";
    const durTag = e.duration > 1 ? ` [${e.duration}h]` : "";

    const lines = [
      `${e.subjectName || "Class"}${durTag}`,
      teacherLine,
      studentLine,
      roomLine,
    ].filter(Boolean);

    const formattedBlock = lines.join("\n");
    const color = hexToPastelRgb(subjectColor(e.subjectName || "Class"));

    const spanRows = Math.max(1, Math.min(e.duration, hours.length - hi));
    for (let k = 0; k < spanRows; k++) {
      const targetRow = hi + k;
      const blockText =
        k === 0
          ? formattedBlock
          : `${e.subjectName || "Class"} (cont.)${e.room ? `\nRoom: ${e.room}` : ""}`;
      cellTexts[targetRow][di] = cellTexts[targetRow][di]
        ? `${cellTexts[targetRow][di]}\n---\n${blockText}`
        : blockText;
      if (!cellColors[targetRow][di]) {
        cellColors[targetRow][di] = color;
      }
    }
  }

  const head = [["Time / Period", ...days]];
  const body = hours.map((h, hi) => [
    h,
    ...days.map((_, di) => cellTexts[hi][di] || "—"),
  ]);

  autoTable(doc, {
    startY: 36,
    margin: { left: 12, right: 12, bottom: 14 },
    head,
    body,
    theme: "grid",
    styles: {
      fontSize: 8,
      cellPadding: 2.5,
      valign: "middle",
      lineColor: [228, 228, 231],
      lineWidth: 0.25,
      textColor: [24, 24, 27],
      overflow: "linebreak",
    },
    headStyles: {
      fillColor: [39, 39, 42], // zinc-800
      textColor: [255, 255, 255],
      fontStyle: "bold",
      halign: "center",
      fontSize: 8.5,
    },
    columnStyles: {
      0: {
        cellWidth: 26,
        fontStyle: "bold",
        fillColor: [244, 244, 245],
        halign: "center",
      },
    },
    didParseCell(data) {
      if (data.section === "body" && data.column.index > 0) {
        const hi = data.row.index;
        const di = data.column.index - 1;
        const bg = cellColors[hi]?.[di];
        if (bg) {
          data.cell.styles.fillColor = bg;
        } else {
          data.cell.styles.textColor = [161, 161, 170];
          data.cell.styles.halign = "center";
        }
      }
    },
  });
}

/**
 * Download a Single Teacher's Timetable as a landscape A4 PDF.
 */
export function downloadTeacherTimetablePdf(
  project: Project,
  timetable: Timetable,
  teacherId: string,
  opts: PdfExportOptions = {}
) {
  const teachers = teacherResources(project);
  const teacher = teachers.find((t) => t.id === teacherId);
  const initialMap = new Map(teachers.map((t) => [t.id, t.initial]));

  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const label = teacher ? `${teacher.initial} — ${teacher.name}` : teacherId;

  drawPageHeader(doc, {
    institution: project.institution.name || project.name,
    projectTitle: project.name,
    subtitle: `Teacher Timetable: ${label}${opts.timetableLabel ? `  •  ${opts.timetableLabel}` : ""}`,
    isTentative: opts.isTentative,
    isFinalized: opts.isFinalized,
    generatedAt: timetable.generatedAt,
  });

  renderResourceMatrixTable(
    doc,
    project,
    timetable.entries,
    { kind: "teacher", id: teacherId },
    initialMap
  );

  addPageFooters(doc, `Teacher ${label}`);
  doc.save(
    `${safeFileSlug(project.name)}_Teacher_${safeFileSlug(teacher?.initial || label)}.pdf`
  );
}

/**
 * Download a Single Class / Section Timetable as a landscape A4 PDF.
 */
export function downloadSectionTimetablePdf(
  project: Project,
  timetable: Timetable,
  studentSetId: string,
  opts: PdfExportOptions = {}
) {
  const sections = studentResources(project);
  const section = sections.find((s) => s.id === studentSetId);
  const teachers = teacherResources(project);
  const initialMap = new Map(teachers.map((t) => [t.id, t.initial]));

  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const label = section ? section.label : studentSetId;

  drawPageHeader(doc, {
    institution: project.institution.name || project.name,
    projectTitle: project.name,
    subtitle: `Class / Section Timetable: ${label}${opts.timetableLabel ? `  •  ${opts.timetableLabel}` : ""}`,
    isTentative: opts.isTentative,
    isFinalized: opts.isFinalized,
    generatedAt: timetable.generatedAt,
  });

  renderResourceMatrixTable(
    doc,
    project,
    timetable.entries,
    { kind: "student", id: studentSetId },
    initialMap
  );

  addPageFooters(doc, `Section ${section?.shortName || label}`);
  doc.save(
    `${safeFileSlug(project.name)}_Section_${safeFileSlug(section?.shortName || label)}.pdf`
  );
}

/**
 * Download the Whole Timetable as a comprehensive multi-page landscape A4 PDF:
 *  - Master Schedule Overview table (all scheduled classes sorted by Day & Hour)
 *  - Dedicated timetable grid for each Class / Section
 *  - Dedicated timetable grid for each Teacher
 */
export function downloadWholeTimetablePdf(
  project: Project,
  timetable: Timetable,
  opts: PdfExportOptions = {}
) {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const teachers = teacherResources(project);
  const initialMap = new Map(teachers.map((t) => [t.id, t.initial]));
  const allStudents = studentResources(project);

  // Page 1: Master Schedule Overview
  drawPageHeader(doc, {
    institution: project.institution.name || project.name,
    projectTitle: project.name,
    subtitle: `Complete Institution Timetable (${timetable.entries.length} Scheduled Classes)${opts.timetableLabel ? `  •  ${opts.timetableLabel}` : ""}`,
    isTentative: opts.isTentative,
    isFinalized: opts.isFinalized,
    generatedAt: timetable.generatedAt,
  });

  const dayOrder = new Map(project.days.map((d, i) => [d.name, i]));
  const hourOrder = new Map(project.hours.map((h, i) => [h.name, i]));

  const sortedEntries = [...timetable.entries].sort((a, b) => {
    const da = dayOrder.get(a.day) ?? 999;
    const db = dayOrder.get(b.day) ?? 999;
    if (da !== db) return da - db;
    const ha = hourOrder.get(a.hour) ?? 999;
    const hb = hourOrder.get(b.hour) ?? 999;
    if (ha !== hb) return ha - hb;
    return a.activityId - b.activityId;
  });

  autoTable(doc, {
    startY: 36,
    margin: { left: 12, right: 12, bottom: 14 },
    head: [
      [
        "#",
        "Day",
        "Start",
        "Dur.",
        "Subject",
        "Teacher(s)",
        "Class / Section(s)",
        "Room",
      ],
    ],
    body: sortedEntries.map((e) => {
      const codes = e.teacherIds
        .map((id) => initialMap.get(id))
        .filter(Boolean)
        .join(", ");
      const teacherDisplay = codes
        ? `${codes} — ${e.teacherNames.join(", ")}`
        : e.teacherNames.join(", ") || "—";
      return [
        String(e.activityId),
        e.day,
        e.hour,
        `${e.duration}h`,
        e.subjectName || "—",
        teacherDisplay,
        e.studentNames.join(", ") || "—",
        e.room || "—",
      ];
    }),
    theme: "striped",
    styles: {
      fontSize: 8,
      cellPadding: 2.2,
      textColor: [24, 24, 27],
    },
    headStyles: {
      fillColor: [39, 39, 42],
      textColor: [255, 255, 255],
      fontStyle: "bold",
    },
  });

  // Prefer Groups/Subgroups that actually have scheduled activities so we don't emit blank pages
  const targetSections = allStudents.filter((s) => s.level === "subgroup").length > 0
    ? allStudents.filter((s) => s.level === "group" || s.level === "subgroup")
    : allStudents;

  // Deduplicate if a group only has 1 subgroup with identical schedule: show groups + multi-subgroup sections
  const sectionsToRender = targetSections.filter((sec) => {
    const m = buildMatrix(project, timetable.entries, {
      kind: "student",
      id: sec.id,
    });
    return m.filtered.length > 0;
  });

  for (const sec of sectionsToRender) {
    doc.addPage("a4", "landscape");
    drawPageHeader(doc, {
      institution: project.institution.name || project.name,
      projectTitle: project.name,
      subtitle: `Class / Section Timetable: ${sec.label}`,
      isTentative: opts.isTentative,
      generatedAt: timetable.generatedAt,
    });
    renderResourceMatrixTable(
      doc,
      project,
      timetable.entries,
      { kind: "student", id: sec.id },
      initialMap
    );
  }

  for (const t of teachers) {
    const m = buildMatrix(project, timetable.entries, {
      kind: "teacher",
      id: t.id,
    });
    if (m.filtered.length === 0) continue;
    doc.addPage("a4", "landscape");
    drawPageHeader(doc, {
      institution: project.institution.name || project.name,
      projectTitle: project.name,
      subtitle: `Teacher Timetable: ${t.initial} — ${t.name}`,
      isTentative: opts.isTentative,
      generatedAt: timetable.generatedAt,
    });
    renderResourceMatrixTable(
      doc,
      project,
      timetable.entries,
      { kind: "teacher", id: t.id },
      initialMap
    );
  }

  addPageFooters(doc, `${project.name || "Complete Timetable"}`);
  doc.save(`${safeFileSlug(project.name)}_Complete_Timetable.pdf`);
}
