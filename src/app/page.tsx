"use client";

import dynamic from "next/dynamic";
import { useEffect } from "react";
import { useProjectStore } from "@/lib/store";
import { CalendarClock } from "lucide-react";
import { useSession } from "next-auth/react";
import { LandingPage } from "@/components/landing/LandingPage";
import { normalizeRole } from "@/lib/roles";

// Load the router-wrapped app only on the client to avoid SSR access to
// `document`/`window` from react-router-dom's HashRouter.
const App = dynamic(
  () => import("@/components/app/App").then((m) => m.App),
  {
    ssr: false,
    loading: () => (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 text-muted-foreground">
        <CalendarClock className="h-8 w-8 animate-pulse text-primary" />
        <p className="text-sm">Loading ScheduleX…</p>
      </div>
    ),
  }
);

export default function Home() {
  const refreshFetStatus = useProjectStore((s) => s.refreshFetStatus);
  const { data: session, status } = useSession();

  useEffect(() => {
    if (session?.user?.id && normalizeRole(session.user.role) === "scheduler") {
      refreshFetStatus();
    }
  }, [session?.user?.id, session?.user?.role, refreshFetStatus]);

  if (status === "loading") {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-white text-neutral-500">
        <CalendarClock className="h-8 w-8 animate-pulse text-[#0A0A0A]" />
        <p className="text-sm">Loading ScheduleX…</p>
      </div>
    );
  }

  if (!session || !session.user?.id) {
    return <LandingPage />;
  }

  return <App />;
}
