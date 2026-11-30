import Link from "next/link";
import type { ReactNode } from "react";
import { UserButton } from "@clerk/nextjs";
import { LiveStatus } from "./live-status";
import "./staff.css";

/** Staff tools page frame: the calendar's header bar, a "← Calendar" link and the title. */
export function StaffShell({ children, demo }: { children: ReactNode; demo?: boolean }) {
  return (
    <div className="pbs">
      <div className="bg" aria-hidden="true"><i className="a" /><i className="b" /><i className="c" /><i className="d" /></div>
      <div className="app">
        <div className="head">
          <header className="top">
            {/* Official CLC logo, used as supplied, on a solid light surface. */}
            {/* eslint-disable-next-line @next/next/no-img-element -- SVG logo, no optimization needed */}
            <img className="logo" src="/brand/clc-logo.svg" alt="The University of Chicago, Chicago Language Center" width={148} height={45} />
            <span className="brandsep" aria-hidden="true" />
            <div className="app-name">
              Pod Booker
              {/* Connection and environment, like the calendar (the title below already says Staff tools). */}
              <small>
                <LiveStatus demo={demo} />
              </small>
            </div>
            <div className="top-r">
              <UserButton />
            </div>
          </header>
          <div className="titlerow">
            <Link href="/" className="back">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="m15 5-7 7 7 7" /></svg>
              Calendar
            </Link>
            <h1>Staff tools</h1>
            <span className="rulestxt">Only staff see this page. Changes go straight to the live calendar.</span>
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}
