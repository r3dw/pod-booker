import { notFound } from "next/navigation";
import { Suspense } from "react";
import { StaffShell } from "@/components/staff-shell";
import StaffTools from "@/components/staff-tools";
import type { Profile, Space } from "@/lib/types";

// Development-only look at the Staff tools layout (no sign-in, no database: lists show "Loading…").
// /dev/staff-preview?tab=add|classes|import|people|history
const SPACES: Space[] = [
  { id: 3, name: "Pod 206", kind: "pod", capacity: 5, bookable_by: ["student", "instructor", "staff"] },
  { id: 4, name: "Pod 207", kind: "pod", capacity: 5, bookable_by: ["student", "instructor", "staff"] },
  { id: 1, name: "Room 208", kind: "room", capacity: 8, bookable_by: ["instructor", "staff"] },
  { id: 2, name: "Room 213", kind: "room", capacity: 8, bookable_by: ["staff"] },
  { id: 5, name: "Pod 215", kind: "pod", capacity: 5, bookable_by: ["student", "instructor", "staff"] },
  { id: 6, name: "Pod 216", kind: "pod", capacity: 5, bookable_by: ["student", "instructor", "staff"] },
];
const ME: Profile = { id: "demo", email: "staff@uchicago.edu", display_name: "Jordan Taylor", role: "staff" };

export default function Page({ searchParams }: PageProps<"/dev/staff-preview">) {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <StaffShell demo>
      <Suspense>
        <Tools searchParams={searchParams} />
      </Suspense>
    </StaffShell>
  );
}

async function Tools({ searchParams }: { searchParams: PageProps<"/dev/staff-preview">["searchParams"] }) {
  const { tab } = await searchParams;
  return <StaffTools me={ME} spaces={SPACES} initialTab={typeof tab === "string" ? tab : undefined} />;
}
