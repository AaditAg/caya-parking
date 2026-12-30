import type { Metadata } from "next";
import { Contact, Draft, List, Section } from "@/components/ui/Prose";

export const metadata: Metadata = { title: "Privacy" };

export default function Page() {
  return (
    <main className="mx-auto w-full max-w-2xl px-5 py-6">
      <h1 className="mb-4 text-2xl font-bold">Privacy</h1>
      <Draft />
      <p className="mt-4">Caya Parking is run by residents so neighbours can share parking spaces. We keep only what that needs. There are no adverts or trackers, and we don&apos;t sell your details.</p>
      <Section title="What we store, and why">
        <List>
          <li><strong>Your name, email, mobile number and villa.</strong> To check that you live here, log you in, send you updates and put you in touch with a neighbour you have a booking with.</li>
          <li><strong>Your password.</strong> Stored in a scrambled form that we can&apos;t read.</li>
          <li><strong>Offers, requests, posts, bookings and messages.</strong> To run the parking sharing.</li>
          <li><strong>Guest number plates.</strong> Only if a host adds them, so the owner knows whose car is on their driveway.</li>
          <li><strong>Problem reports.</strong> So an admin can help.</li>
          <li><strong>One login cookie.</strong> It keeps you logged in for up to 30 days. A scrambled form of your internet address is also kept briefly, to stop people guessing passwords.</li>
        </List>
      </Section>
      <Section title="Who can see it">
        <List>
          <li><strong>Anyone with an account</strong> sees villa numbers with free spaces, which villas have joined, parking posts and their notes. They don&apos;t see names, mobile numbers or number plates. We ask that only residents sign up, but we don&apos;t check each person first.</li>
          <li><strong>Others registered at your villa</strong> share its offers, requests and bookings with you.</li>
          <li><strong>A villa you ask directly</strong> sees your villa number and message. No other residents do.</li>
          <li><strong>The two villas in a confirmed booking</strong> see each other&apos;s name and mobile number, and the guests&apos; number plates. This stops if the booking is cancelled.</li>
          <li><strong>Guests</strong> can be sent a link by the host. Anyone with it sees which two villas are involved, the booking times, the owner&apos;s parking note and a map with villa numbers. It shows no names, mobile numbers or number plates, and stops working 3 hours after the booking ends.</li>
          <li><strong>Admins</strong> see residents&apos; names, emails and villas, and problem reports. The people who run the website can also reach the database.</li>
          <li><strong>Our hosting companies</strong> store and process the data for us: Supabase holds the database in Ireland and Vercel runs the website. Google delivers our emails through Gmail.</li>
          <li><strong>Other visitors who aren&apos;t logged in</strong> see no resident or villa details.</li>
        </List>
      </Section>
      <Section title="How long we keep it">
        <List>
          <li>Number plates are hidden 7 days after a booking ends, and deleted soon after. They&apos;re deleted straight away if the booking is cancelled.</li>
          <li>Notifications are deleted after 90 days.</li>
          <li>Your account and booking history are kept until you ask us to delete your account.</li>
        </List>
      </Section>
      <Section title="Deleting your account">
        <p>Email <Contact /> from the address you signed up with. An admin will close your account and delete your name, email, mobile number and password. Past bookings then show only villa numbers. Copies in backups are removed as those backups expire.</p>
        <p>You can change your name and mobile number yourself on the Account page. For anything else about your details, use the same address.</p>
      </Section>
    </main>
  );
}
