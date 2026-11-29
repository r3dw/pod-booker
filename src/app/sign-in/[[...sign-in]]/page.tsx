import { Suspense } from "react";
import { SignIn } from "@clerk/nextjs";
import "./sign-in.css";

const SERIF = 'ui-serif, "New York", "Iowan Old Style", Georgia, serif';
const SANS = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

export default function Page() {
  return (
    <main className="pb-signin">
      <div className="bg" aria-hidden="true"><i className="a" /><i className="b" /><i className="c" /><i className="d" /></div>
      <div className="col">
        <header className="brand">
          {/* Official CLC logo, used as supplied, on a solid light surface. */}
          {/* eslint-disable-next-line @next/next/no-img-element -- SVG logo, no optimization needed */}
          <img src="/brand/clc-logo.svg" alt="The University of Chicago, Chicago Language Center" width={140} height={43} />
          <span className="sep" aria-hidden="true" />
          <span className="name">Pod Booker</span>
        </header>

        <section className="intro">
          <h1>Book a study pod at the Language Center</h1>
          <p>See which pods and rooms are free right now, and book one in two taps.</p>
          <div className="points" aria-hidden="true">
            <span>Live availability</span>
            <span>Pods 206 · 207 · 215 · 216</span>
            <span>Mon–Fri, 8:30–5:00</span>
          </div>
        </section>

        <p className="note">
          Sign in with your <b>@uchicago.edu</b> email. We’ll email you a code, no password needed.
        </p>

        <Suspense>
          <SignIn
            appearance={{
              variables: { colorPrimary: "#800000", fontFamily: SANS, fontFamilyButtons: SANS, borderRadius: "14px" },
              elements: {
                headerTitle: { fontFamily: SERIF, fontWeight: 400, fontSize: "22px" },
                cardBox: { boxShadow: "0 18px 40px rgba(60,45,25,.14)", width: "100%" },
                rootBox: { width: "100%" },
              },
            }}
          />
        </Suspense>

        <p className="fine">Only University of Chicago accounts can use Pod Booker.</p>
      </div>
    </main>
  );
}
