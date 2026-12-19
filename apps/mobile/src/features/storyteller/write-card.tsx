/**
 * Asking for a chapter (rulings 261, 286, 289): the next unwritten week, or
 * all of them up to the latest, oldest first. Before the first chapter, and
 * again whenever another path is shared, it shows exactly what will be sent.
 */
import { useState } from "react";
import { ChapterTone } from "@cultivation/schema";
import { unwrittenWeeks } from "@cultivation/rules";
import { useDeviceSetting } from "../../lib/device-setting";
import { useStore } from "../../lib/store";
import { Button, Card, Note, Row, Segmented, T, words } from "../../lib/ui";
import { WhatIsSent } from "./sent";
import { useWriter } from "./writer";

type Pick = ChapterTone | "roll";
const chapters = (n: number) => (n === 1 ? "1 chapter" : `${n} chapters`);

export function WriteCard() {
  const { state, now } = useStore();
  const { progress, last, write, stop } = useWriter();
  const [tone, setTone] = useState<Pick>("roll");
  const [reach, setReach] = useState<"next" | "all">("next");
  const [asking, setAsking] = useState(false);
  const [agreed, setAgreed] = useDeviceSetting<{ body: boolean; soul: boolean } | null>("storyteller_agreed", null);
  const open = unwrittenWeeks(state, now);

  if (progress) {
    return (
      <Card title="The storyteller is writing">
        <T>{`Chapter ${progress.at} of ${progress.of}: the week of ${progress.week}.`}</T>
        <T muted>{progress.step === "waiting" ? "The server is busy: trying again shortly." : progress.step === "again" ? "The first version didn't pass this phone's check: asking for another." : "A chapter takes a minute or two. Keep the app open; you can look around meanwhile."}</T>
        <Button label="Stop" kind="ghost" onPress={stop} />
      </Card>
    );
  }
  const result = last ? (
    <>
      {last.written.length > 0 ? <Note text={`Written: ${chapters(last.written.length)}.`} /> : null}
      {last.stopped ? <Note text={`The week of ${last.stopped.week} isn't written: ${last.stopped.text}.`} error /> : null}
    </>
  ) : null;
  const next = open[0];
  if (next === undefined) {
    return (
      <Card title="The next chapter">
        {result}
        <T muted>Every finished week has its chapter. This week&apos;s can be written from Monday.</T>
      </Card>
    );
  }
  const week = reach === "all" ? open.at(-1)! : next;
  const count = reach === "all" ? open.length : 1;
  const { sharing } = state.narrative;
  const news = agreed === null || (sharing.body && !agreed.body) || (sharing.soul && !agreed.soul);
  const go = () => {
    setAsking(false);
    setAgreed({ ...sharing });
    write(week, tone === "roll" ? null : tone);
  };
  return (
    <Card title="The next chapter">
      {result}
      <T>{open.length === 1 ? `The week of ${next} has no chapter yet.` : `${open.length} weeks have no chapter yet, the oldest the week of ${next}. They are written in order.`}</T>
      {open.length > 1 ? (
        <Segmented
          value={reach}
          options={[
            { value: "next", label: `Week of ${next}` },
            { value: "all", label: `All ${open.length}` },
          ]}
          onChange={setReach}
        />
      ) : null}
      <T muted>{count > 1 ? `The tone of the last one, the week of ${week}; the earlier ones are rolled.` : "The tone"}</T>
      <Segmented value={tone} options={[{ value: "roll" as Pick, label: "Roll it" }, ...ChapterTone.options.map((t) => ({ value: t as Pick, label: words(t) }))]} onChange={setTone} />
      {asking ? (
        <>
          <T>{`This is everything that leaves your phone for the week of ${next}${count > 1 ? "; the later weeks send the same kinds of things" : ""}. The server adds the lore and passes it to the writer; it keeps nothing.`}</T>
          <WhatIsSent week={next} />
          <Row>
            <Button label={`Send it and write ${chapters(count)}`} onPress={go} />
            <Button label="Not now" kind="ghost" onPress={() => setAsking(false)} />
          </Row>
        </>
      ) : (
        <Button label={`Write ${chapters(count)}`} onPress={news ? () => setAsking(true) : go} />
      )}
    </Card>
  );
}
