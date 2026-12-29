'use client';

import Link from 'next/link';
import { useEffect, useRef } from 'react';

/** Shown when a page fails in a way that it does not handle itself. */
export default function ErrorPage({ reset }: { reset: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  return (
    <main>
      <h1 ref={heading} tabIndex={-1}>
        This page failed
      </h1>
      <p role="alert" className="problem">
        Something went wrong, so nothing is shown.
      </p>
      <div className="actions">
        <button type="button" onClick={reset}>
          Try again
        </button>
        <Link href="/">Go to the start page</Link>
      </div>
    </main>
  );
}
