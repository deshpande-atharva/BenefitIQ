import type { ReactNode } from 'react';
import { Header } from '../app/header';
import type { Ask, Opened, Viewer } from '../server/page';

export const Unavailable = ({ what }: { what: string }) => (
  <p role="alert" className="problem">
    {what} cannot be shown right now. Try again in a few minutes.
  </p>
);

export const Loading = ({ what }: { what: string }) => (
  <p role="status" className="loading">
    Loading {what}…
  </p>
);

export function Footer() {
  return (
    <footer>
      <p>
        BenefitIQ does not enroll you or anyone else in a plan. Results are estimates from public
        plan data and synthetic people. They are not a recommendation and not advice.
      </p>
    </footer>
  );
}

/** The frame of every page behind the sign-in, with what to show when the content cannot be. */
export function Shell({
  title,
  what,
  opened,
  wide = false,
  children,
}: {
  title: string;
  /** The content, as the start of a sentence. */
  what: string;
  opened: Opened;
  wide?: boolean;
  children: (ask: Ask, viewer: Viewer) => ReactNode;
}) {
  return (
    <>
      <Header signedIn viewer={opened.viewer} />
      <main className={wide ? 'wide' : undefined}>
        <h1 tabIndex={-1}>{title}</h1>
        {opened.state === 'ready' ? children(opened.ask, opened.viewer) : null}
        {opened.state === 'unavailable' ? <Unavailable what={what} /> : null}
        {opened.state === 'other-role' ? (
          <p role="alert" className="problem">
            Your account has no access to this page.
          </p>
        ) : null}
      </main>
      <Footer />
    </>
  );
}
