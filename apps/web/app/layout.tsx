import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { FocusOnNavigation } from '../components/focus';
import './globals.css';

export const metadata: Metadata = {
  title: 'BenefitIQ',
  description: 'ICHRA decision support using public plan data and synthetic people.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <FocusOnNavigation />
        {children}
      </body>
    </html>
  );
}
