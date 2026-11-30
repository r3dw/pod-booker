"use client";

// The live connection, shared by the calendar and the staff tools header.
// The database broadcasts {space_id, day} (no names) on a private "calendar" channel after every
// booking change. This joins it with a fresh Clerk token, retries with back-off, rejoins when the
// tab comes back, and reports the state for the header's Live / Connecting / Reconnecting word.
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useRef, useState } from "react";

export type Conn = "connecting" | "live" | "retrying";

export function useLiveChannel(
  supabase: SupabaseClient,
  ready: boolean,
  handlers: {
    /** A booking changed on `day` (YYYY-MM-DD). */
    onChange?: (day: string | undefined) => void;
    /** Joined (or rejoined), or the tab came back: anything missed should be reloaded. */
    onResync?: () => void;
  } = {},
): Conn {
  const [conn, setConn] = useState<Conn>("connecting");
  const ref = useRef(handlers);
  useEffect(() => {
    ref.current = handlers;
  });

  useEffect(() => {
    if (!ready) return;
    let disposed = false;
    let current: RealtimeChannel | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;
    let connecting = false;

    const connect = async () => {
      if (connecting) return;
      connecting = true;
      // Store a fresh Clerk token before joining, or the join can race the token and be refused.
      try {
        await supabase.realtime.setAuth();
      } catch (e) {
        console.warn("[realtime] could not get a token:", e);
      }
      connecting = false;
      if (disposed) return;
      const channel = supabase
        .channel("calendar", { config: { private: true } })
        .on("broadcast", { event: "booking_changed" }, ({ payload }) => ref.current.onChange?.(payload?.day));
      current = channel;
      channel.subscribe((status, err) => {
        if (disposed || channel !== current) return;
        if (status === "SUBSCRIBED") {
          attempt = 0;
          setConn("live");
          ref.current.onResync?.();
          return;
        }
        console.warn(`[realtime] ${status}${err ? `: ${err.message}` : ""}`);
        setConn("retrying");
        current = null;
        supabase.removeChannel(channel);
        clearTimeout(retryTimer);
        retryTimer = setTimeout(connect, [1_000, 5_000, 10_000, 30_000][Math.min(attempt++, 3)]);
      });
    };
    connect();

    const onReturn = () => {
      if (document.visibilityState !== "visible") return;
      ref.current.onResync?.();
      if (!current && !connecting) {
        clearTimeout(retryTimer);
        attempt = 0;
        connect();
      }
    };
    window.addEventListener("focus", onReturn);
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      disposed = true;
      clearTimeout(retryTimer);
      window.removeEventListener("focus", onReturn);
      document.removeEventListener("visibilitychange", onReturn);
      if (current) supabase.removeChannel(current);
    };
  }, [ready, supabase]);

  return conn;
}

/** Which copy of the app this is (null on the live site), so development pages are easy to tell apart. */
export function envTag(demo?: boolean): { tag: "Demo" | "Local" | "Preview"; title: string } | null {
  if (demo) return { tag: "Demo", title: "Sample data, nothing is saved" };
  if (process.env.NODE_ENV === "development") return { tag: "Local", title: "Local dev server" };
  if (process.env.NEXT_PUBLIC_VERCEL_ENV === "preview") return { tag: "Preview", title: "Vercel preview deployment" };
  return null;
}

export const connText = (conn: Conn) =>
  conn === "live"
    ? { cls: "conn-live", word: "Live", title: "Changes appear instantly" }
    : conn === "connecting"
      ? { cls: "conn-wait", word: "Connecting", title: "Connecting to live updates…" }
      : { cls: "conn-down", word: "Reconnecting", title: "Live connection lost; refreshing every 15 seconds" };
