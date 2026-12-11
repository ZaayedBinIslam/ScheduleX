"use client";

import {
  HashRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import { useSession } from "next-auth/react";
import { useEffect } from "react";
import { Layout } from "./Layout";
import { Dashboard } from "@/components/app/Dashboard";
import { ProjectWorkspace } from "@/components/app/ProjectWorkspace";
import { GeneratePage } from "@/components/app/GeneratePage";
import { TimetablePage } from "@/components/timetable/TimetablePage";
import { AdminPortal } from "@/components/admin/AdminPortal";
import { PortalTimetableView } from "@/components/portal/PortalTimetableView";
import { useProjectStore } from "@/lib/store";
import { normalizeRole } from "@/lib/roles";

export function App() {
  return (
    <HashRouter>
      <AppRoutes />
    </HashRouter>
  );
}

function AppRoutes() {
  const { data: session } = useSession();
  const role = normalizeRole(session?.user?.role);
  const location = useLocation();
  const load = useProjectStore((s) => s.load);
  const currentId = useProjectStore((s) => s.project?.id);

  // Only schedulers load editable project workspaces
  const match = location.pathname.match(/^\/project\/([^/]+)/);
  const urlProjectId = match?.[1];
  useEffect(() => {
    if (
      role === "scheduler" &&
      urlProjectId &&
      urlProjectId !== "new" &&
      urlProjectId !== currentId
    ) {
      load(urlProjectId);
    }
  }, [role, urlProjectId, currentId, load]);

  if (role === "admin") {
    return (
      <Layout>
        <Routes>
          <Route path="/" element={<AdminPortal />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Layout>
    );
  }

  if (role === "teacher") {
    return (
      <Layout>
        <Routes>
          <Route
            path="/"
            element={<PortalTimetableView role="teacher" />}
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Layout>
    );
  }

  if (role === "student") {
    return (
      <Layout>
        <Routes>
          <Route
            path="/"
            element={<PortalTimetableView role="student" />}
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Layout>
    );
  }

  // Scheduler workspace
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Dashboard activeTab="projects" />} />
        <Route
          path="/timetables"
          element={<Dashboard activeTab="timetables" />}
        />
        <Route path="/requests" element={<Dashboard activeTab="requests" />} />
        <Route path="/project/new" element={<Navigate to="/" replace />} />
        <Route path="/project/:id" element={<ProjectWorkspace />} />
        <Route path="/project/:id/generate" element={<GeneratePage />} />
        <Route path="/project/:id/timetable" element={<TimetablePage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  );
}
