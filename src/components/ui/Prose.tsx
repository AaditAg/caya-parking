import type { ReactNode } from "react";
import { CONTACT_EMAIL } from "@/lib/contact";

export const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="mt-7 space-y-3"><h2 className="text-lg font-bold">{title}</h2>{children}</section>
);
export const List = ({ children }: { children: ReactNode }) => <ul className="list-disc space-y-2 pl-5">{children}</ul>;
export const Draft = () => <p className="rounded-xl bg-clay-soft px-3 py-2 text-sm font-medium">Draft. This page has not been finalised yet.</p>;
export const Contact = () => (CONTACT_EMAIL ? <a className="link" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> : <strong>[contact email to be added]</strong>);
