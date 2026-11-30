import Link from "next/link";
import { Suspense } from "react";
import { auth } from "@clerk/nextjs/server";
import StaffTools from "@/components/staff-tools";
import { createServerSupabase } from "@/lib/supabase";
import type { Profile, Space } from "@/lib/types";
import { StaffShell } from "@/components/staff-shell";

export default function StaffPage({ searchParams }: PageProps<"/staff">) {
  return (
    <StaffShell>
      <Suspense fallback={<div className="panelwrap"><div className="panel glass reeded"><p className="muted">Loading…</p></div></div>}>
        <Gate searchParams={searchParams} />
      </Suspense>
    </StaffShell>
  );
}

async function Gate({ searchParams }: { searchParams: PageProps<"/staff">["searchParams"] }) {
  await auth.protect();
  const supabase = createServerSupabase();
  const { data: profile } = await supabase.rpc("ensure_profile");
  // UI gate only; every staff action is also checked in the database.
  if ((profile as Profile | null)?.role !== "staff") {
    return (
      <div className="panelwrap">
        <div className="panel glass reeded">
          <div className="tool-h"><div><h2>This page is for staff</h2><p>Your account can book on the calendar, but staff tools need a staff role.</p></div></div>
          <Link href="/" className="btn-p">Back to the calendar</Link>
        </div>
      </div>
    );
  }
  const { data: spaces } = await supabase
    .from("spaces")
    .select("id, name, kind, capacity, bookable_by")
    .eq("active", true)
    .order("id");
  const { tab } = await searchParams;
  // Room-number order, like the calendar.
  const num = (s: Space) => Number(s.name.match(/\d+/)?.[0] ?? 0);
  const sorted = ((spaces ?? []) as Space[]).sort((a, b) => num(a) - num(b));
  return <StaffTools me={profile as Profile} spaces={sorted} initialTab={typeof tab === "string" ? tab : undefined} />;
}
