"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="mx-auto max-w-md px-5 py-20 text-center">
      <h1 className="text-2xl font-bold">Something went wrong</h1>
      <p className="mt-2 text-muted">Your parking hasn&apos;t been changed. Please try again.</p>
      <button type="button" className="btn-main mt-6" onClick={reset}>Try again</button>
    </main>
  );
}
