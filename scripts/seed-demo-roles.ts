import bcrypt from "bcrypt";
import { db } from "../src/lib/db";
import { newProject, type Project } from "../src/lib/fet/types";
import { createProject, setTimetable } from "../src/lib/fet/projectService";
import { fallbackSchedule } from "../src/lib/fet/scheduler";
import {
  recordGeneratedTimetable,
  setTentativeTimetable,
} from "../src/lib/fet/timetableService";

async function main() {
  const passwordHash = await bcrypt.hash("Password123!", 10);

  const demoUsers = [
    {
      email: "demo.admin@schedulex.edu",
      name: "Dr. Farhan Admin",
      role: "admin",
      organization: "State University of Technology",
    },
    {
      email: "demo.scheduler@schedulex.edu",
      name: "Nadia Rahman (Scheduler)",
      role: "scheduler",
      organization: "State University of Technology",
    },
    {
      email: "demo.teacher@schedulex.edu",
      name: "Dr. Ahmed (AHM)",
      role: "teacher",
      organization: "State University of Technology",
    },
    {
      email: "demo.student@schedulex.edu",
      name: "Rafiq Hasan (CR - 1A)",
      role: "student",
      organization: "State University of Technology",
    },
  ];

  const createdUsers: Record<string, string> = {};
  for (const u of demoUsers) {
    const record = await db.user.upsert({
      where: { email: u.email },
      update: {
        name: u.name,
        role: u.role,
        organization: u.organization,
        passwordHash,
      },
      create: {
        email: u.email,
        name: u.name,
        role: u.role,
        organization: u.organization,
        passwordHash,
      },
    });
    createdUsers[u.role] = record.id;
  }

  const schedulerId = createdUsers["scheduler"];
  const teacherUserId = createdUsers["teacher"];

  // Check if demo project already exists for demo.scheduler
  let existingProj = await db.project.findFirst({
    where: {
      userId: schedulerId,
      name: "Fall 2026 — CSE Department",
    },
  });

  let projectId: string;
  if (!existingProj) {
    const p: Project = newProject("Fall 2026 — CSE Department");
    p.institution = {
      name: "State University of Technology",
      comments: "Computer Science & Engineering Semester Schedule",
    };
    p.days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"].map(
      (name) => ({ name })
    );
    p.hours = [
      "08:00",
      "09:00",
      "10:00",
      "11:00",
      "12:00",
      "14:00",
      "15:00",
    ].map((name) => ({ name }));

    p.teachers = [
      { id: "t1", name: "Dr. Ahmed", code: "AHM", maxHoursDaily: 4 },
      { id: "t2", name: "Prof. Khan", code: "PK", maxHoursDaily: 4 },
      { id: "t3", name: "Dr. Rahman", code: "DR", maxHoursDaily: 4 },
      { id: "t4", name: "Ms. Sultana", code: "MS", maxHoursDaily: 4 },
    ];
    p.subjects = [
      { id: "s1", name: "Algorithms" },
      { id: "s2", name: "Data Structures" },
      { id: "s3", name: "Database Systems" },
      { id: "s4", name: "Operating Systems" },
      { id: "s5", name: "Software Engineering Lab" },
    ];
    p.activityTags = [
      { id: "at1", name: "Lecture" },
      { id: "at2", name: "Lab" },
    ];
    p.students = [
      {
        id: "y1",
        name: "Year 1",
        numberOfStudents: 120,
        groups: [
          {
            id: "g1",
            name: "Section 1A",
            numberOfStudents: 60,
            subgroups: [
              { id: "sg1", name: "1A.1", numberOfStudents: 30 },
              { id: "sg2", name: "1A.2", numberOfStudents: 30 },
            ],
          },
          {
            id: "g2",
            name: "Section 1B",
            numberOfStudents: 60,
            subgroups: [
              { id: "sg3", name: "1B.1", numberOfStudents: 30 },
              { id: "sg4", name: "1B.2", numberOfStudents: 30 },
            ],
          },
        ],
      },
    ];
    p.rooms = [
      {
        id: "r1",
        name: "Room 301",
        building: "Academic Block",
        capacity: 65,
        virtual: false,
      },
      {
        id: "r2",
        name: "Room 302",
        building: "Academic Block",
        capacity: 65,
        virtual: false,
      },
      {
        id: "r3",
        name: "CSE Lab 1",
        building: "Tech Building",
        capacity: 35,
        virtual: false,
      },
    ];

    const acts = [
      { t: ["t1"], s: "s1", sg: ["sg1", "sg2"], d: 2, tag: ["at1"] },
      { t: ["t2"], s: "s2", sg: ["sg1", "sg2"], d: 1, tag: ["at1"] },
      { t: ["t3"], s: "s3", sg: ["sg1", "sg2"], d: 2, tag: ["at1"] },
      { t: ["t4"], s: "s4", sg: ["sg3", "sg4"], d: 2, tag: ["at1"] },
      { t: ["t1"], s: "s5", sg: ["sg1"], d: 2, tag: ["at2"] },
      { t: ["t1"], s: "s5", sg: ["sg2"], d: 2, tag: ["at2"] },
      { t: ["t4"], s: "s5", sg: ["sg3"], d: 2, tag: ["at2"] },
      { t: ["t2"], s: "s1", sg: ["sg3", "sg4"], d: 2, tag: ["at1"] },
      { t: ["t3"], s: "s4", sg: ["sg1", "sg2"], d: 1, tag: ["at1"] },
      { t: ["t2"], s: "s3", sg: ["sg3", "sg4"], d: 1, tag: ["at1"] },
    ];
    let aid = 1;
    for (const a of acts) {
      p.activities.push({
        id: aid++,
        teachers: a.t,
        subject: a.s,
        activityTags: a.tag,
        students: a.sg,
        duration: a.d,
        totalDuration: a.d,
        activityGroupId: 0,
        isSplit: false,
        active: true,
        comments: "",
      });
    }

    const saved = await createProject(p, schedulerId);
    projectId = saved.id;

    const tt = fallbackSchedule(saved);
    await setTimetable(projectId, tt, "generated", schedulerId);
    const rec = await recordGeneratedTimetable({
      projectId,
      userId: schedulerId,
      projectName: saved.name,
      timetable: tt,
    });

    const hasTentative = await db.generatedTimetable.findFirst({
      where: { isTentative: true },
    });
    if (!hasTentative) {
      await setTentativeTimetable(rec.id, true);
    }

    // Create 1 sample pending change request from Dr. Ahmed if none exist
    const ahmEntry = tt.entries.find((e) => e.teacherIds.includes("t1"));
    if (ahmEntry) {
      const targetDay = ahmEntry.day === "Monday" ? "Thursday" : "Monday";
      await db.timetableChangeRequest.create({
        data: {
          timetableId: rec.id,
          requesterId: teacherUserId,
          requesterRole: "teacher",
          requesterName: "Dr. Ahmed (AHM)",
          resourceKind: "teacher",
          resourceId: "t1",
          resourceLabel: "AHM — Dr. Ahmed",
          activityId: ahmEntry.activityId,
          subjectName: ahmEntry.subjectName,
          fromDay: ahmEntry.day,
          fromHour: ahmEntry.hour,
          fromRoom: ahmEntry.room,
          toDay: targetDay,
          toHour: "10:00",
          toRoom: ahmEntry.room,
          reason: "Departmental research committee meeting during early slot.",
          status: "pending",
        },
      });
    }
    console.log("Seeded demo project & tentative timetable:", projectId);
  } else {
    projectId = existingProj.id;
    console.log("Demo project already exists:", projectId);
  }

  console.log("Demo accounts ready (Password123!):");
  for (const u of demoUsers) {
    console.log(`  [${u.role}] ${u.email}`);
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
