import Link from "next/link";
import { VILLAS } from "@/data/villas";
import { Scenery } from "@/components/map/Scenery";
import { VillaBody } from "@/components/map/VillaShape";
import { Logo } from "@/components/ui/Footer";

/** Purely decorative: no villa numbers and no live data. */
const DecorativeMap = () => (
  <svg viewBox="60 130 1130 960" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className="h-full w-full">
    <Scenery labels={false} />
    {VILLAS.map((v, i) => (
      <g key={i} transform={`translate(${v.x} ${v.y}) rotate(${v.rotation})`}><VillaBody frontage={v.frontage} rear={v.rear} depth={v.depth} /></g>
    ))}
  </svg>
);

export default function Landing() {
  return (
    <main>
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4">
        <Logo />
        <Link href="/login" className="btn-quiet">Log in</Link>
      </header>
      <div className="mx-auto grid max-w-6xl gap-8 px-5 pb-8 md:grid-cols-[1fr_1.25fr] md:items-center">
        <div>
          <h1 className="text-[2.1rem] leading-tight font-bold md:text-5xl">Guests coming over? Borrow a neighbour&apos;s space.</h1>
          <p className="mt-4 text-lg text-muted">Every villa has two parking spaces, and many sit unused in the evening. Offer yours when you don&apos;t need it, and ask for one when you do. It&apos;s free, and only for people who live in Caya and Caya II.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/register" className="btn-main">Create an account</Link>
            <Link href="/login" className="btn-quiet">Log in</Link>
          </div>
          <p className="mt-4 text-sm text-muted">Sign up with your villa number. An admin approves each resident before they can see anything.</p>
        </div>
        <div className="h-72 overflow-hidden rounded-3xl border border-line md:h-[30rem]"><DecorativeMap /></div>
      </div>
      <section className="mx-auto max-w-6xl px-5 pb-10" aria-label="How it works">
        <dl className="grid gap-5 border-t border-line pt-6 md:grid-cols-3">
          <div><dt className="font-bold">Offer a space</dt><dd className="mt-1 text-muted">Tap your villa on the map, choose one or two spaces, and say when they&apos;re free.</dd></div>
          <div><dt className="font-bold">Ask your neighbours</dt><dd className="mt-1 text-muted">Pick the closest free spaces, or post what you need and let people come to you.</dd></div>
          <div><dt className="font-bold">Your details stay private</dt><dd className="mt-1 text-muted">Names and mobile numbers are shared only between the two villas in a confirmed booking.</dd></div>
        </dl>
      </section>
      <p className="px-5 text-center font-semibold text-green">With <span role="img" aria-label="love">❤️</span> by Aadit from Villa 125</p>
    </main>
  );
}
