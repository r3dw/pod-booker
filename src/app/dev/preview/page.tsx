import { notFound } from "next/navigation";
import { Suspense } from "react";
import Preview from "./preview";

// Development-only preview of the calendar with sample data (no sign-in, no database).
// /dev/preview?now=11:10&role=student   (role: student | instructor | staff)
export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <Suspense>
      <Preview />
    </Suspense>
  );
}
