"use client";

import { useState } from "react";
import { createOfferAction, updateOfferAction } from "@/server/actions";
import type { WindowInput } from "@/server/parking";
import { spacesLabel } from "@/lib/labels";
import { BayPicker } from "../Driveway";
import { ErrorNote, Field, useAction } from "../ui/forms";
import { quickWindows, windowProblem, WindowPicker } from "../WindowPicker";

export interface OfferDraft { id: string; spaces: number; window: WindowInput; note: string; started: boolean }

export function OfferForm({ now, edit, onDone }: { now: number; edit?: OfferDraft; onDone: (message: string) => void | Promise<void> }) {
  const [spaces, setSpaces] = useState(edit?.spaces ?? 1);
  const [window, setWindow] = useState<WindowInput>(() => edit?.window ?? quickWindows(now)[0].value);
  const [note, setNote] = useState(edit?.note ?? "");
  const { busy, error, run } = useAction();
  const started = edit?.started ?? false;
  const problem = started ? "" : windowProblem(window, now);
  const save = () => {
    const input = { spaces, window, note };
    return run<unknown>(async () => (edit ? await updateOfferAction({ id: edit.id, ...input }) : await createOfferAction(input)), () => onDone(edit ? "Your offer has been updated." : `Thank you! ${spacesLabel(spaces)} now showing on the map.`));
  };
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <BayPicker spaces={spaces} onChange={setSpaces} />
      <WindowPicker value={window} now={now} onChange={setWindow} fixedStart={started} />
      <Field label="Note (optional)" value={note} maxLength={140} placeholder="e.g. left side of driveway" onChange={(e) => setNote(e.target.value)} hint="All residents can see this, so leave out names and phone numbers." />
      <ErrorNote>{error}</ErrorNote>
      <button className="btn-main w-full" disabled={busy || !!problem}>{busy ? "Saving…" : edit ? "Save changes" : `Offer ${spacesLabel(spaces)}`}</button>
    </form>
  );
}
