import Link from "next/link";
export default function NotFound() {
  return (
    <main className="mx-auto max-w-md px-5 py-20 text-center">
      <h1 className="text-2xl font-bold">We can&apos;t find that page</h1>
      <p className="mt-2 text-muted">It may have been removed, or it belongs to another villa.</p>
      <Link href="/" className="btn-main mt-6">Back to Caya Parking</Link>
    </main>
  );
}
