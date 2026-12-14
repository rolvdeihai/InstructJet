// app/business-support/page.tsx
//
// Member area of the Business Support Program (was /leadership-info, which
// redirects here). Sections are picked with ?tab= (see support-sections.ts).
import { Suspense } from 'react';
import type { Metadata } from 'next';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import ToolsLayout from '@/components/ToolsLayout';
import BusinessSupportClient from '@/components/program/BusinessSupportClient';

export const metadata: Metadata = {
  title: 'Business Support – InstructJet',
  robots: { index: false, follow: false },
};

function Loading() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 py-24 text-center">
      <div className="h-10 w-10 animate-spin rounded-full border-b-2 border-primary-600" />
      <p className="text-gray-600">Loading…</p>
    </div>
  );
}

export default function BusinessSupportPage() {
  return (
    <>
      <Navbar />
      <ToolsLayout>
        {/* The client reads ?tab= with useSearchParams */}
        <Suspense fallback={<Loading />}>
          <BusinessSupportClient />
        </Suspense>
        <Footer />
      </ToolsLayout>
    </>
  );
}
