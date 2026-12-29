import Link from "next/link";

export const Footer = () => (
  <footer className="px-5 py-6 text-center text-sm text-muted">
    <p>Run by residents. Not affiliated with the developer or community management.</p>
    <p className="mt-2 flex justify-center gap-5"><Link className="link" href="/privacy">Privacy</Link><Link className="link" href="/terms">Terms</Link></p>
  </footer>
);
export const Logo = () => (
  <span className="flex items-center gap-2 font-bold whitespace-nowrap">
    <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#1f5b42" /><path d="M6 15L16 7l10 8M9 13.500V25h14V13.500" fill="none" stroke="#fff" strokeWidth="2.200" strokeLinecap="round" strokeLinejoin="round" /><path d="M14 22v-6h2.500a1.900 1.900 0 0 1 0 3.800H14" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
    Caya Parking
  </span>
);
