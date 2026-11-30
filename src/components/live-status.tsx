"use client";

// Staff tools header: the same Live / Connecting / Reconnecting word and Local / Preview / Demo
// badge as the calendar. It joins the same private live channel, so it shows whether the
// connection the calendar depends on is working.
import { useSupabase } from "@/lib/supabase-browser";
import { connText, envTag, useLiveChannel } from "@/lib/live";

export function LiveStatus({ demo }: { demo?: boolean }) {
  const { supabase, ready } = useSupabase();
  const conn = useLiveChannel(supabase, ready && !demo);
  const status = connText(demo ? "live" : conn);
  const env = envTag(demo);
  return (
    <>
      <span className={status.cls} title={status.title}>
        {status.word}
      </span>
      {env && (
        <span className={`env env-${env.tag.toLowerCase()}`} title={env.title}>
          {env.tag}
        </span>
      )}
    </>
  );
}
