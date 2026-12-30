import type { Metadata } from "next";
import { Contact, Draft, List, Section } from "@/components/ui/Prose";

export const metadata: Metadata = { title: "Terms" };

export default function Page() {
  return (
    <main className="mx-auto w-full max-w-2xl px-5 py-6">
      <h1 className="mb-4 text-2xl font-bold">Terms</h1>
      <Draft />
      <p className="mt-4">Caya Parking helps neighbours lend each other parking spaces. It&apos;s run by residents and isn&apos;t affiliated with the developer or community management.</p>
      <Section title="Who can use it">
        <p>Residents of Caya and Caya II only. An admin can close the account of anyone who doesn&apos;t live here. Use your real name and your own villa number, and keep your password to yourself.</p>
      </Section>
      <Section title="If you offer a space">
        <List>
          <li>Offer only spaces at your own villa that you&apos;re allowed to share.</li>
          <li>Keep the space free once you&apos;ve approved a booking. If plans change, cancel as early as you can.</li>
        </List>
      </Section>
      <Section title="If you borrow a space">
        <List>
          <li><strong>You&apos;re responsible for your guests</strong>, including how they park, when they leave and any damage they cause.</li>
          <li>Use only the spaces and times you booked, and don&apos;t block anyone&apos;s way.</li>
          <li>Tell your guests which gate and villa to use, and ask before adding their number plates.</li>
        </List>
      </Section>
      <Section title="For everyone">
        <List>
          <li>Sharing is free. Don&apos;t charge for spaces.</li>
          <li>Use a neighbour&apos;s contact details only for the booking you share.</li>
          <li>Community rules still apply to parking and visitors.</li>
          <li>Admins can close accounts that break these terms.</li>
        </List>
      </Section>
      <Section title="What we can't promise">
        <p>This is a free service run by volunteers. We can&apos;t guarantee that it will always work or that a space will be available. Arrangements are between neighbours, and we aren&apos;t a party to them.</p>
      </Section>
      <Section title="Questions"><p>Email <Contact />.</p></Section>
    </main>
  );
}
