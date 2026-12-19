/**
 * The Journal (rulings 262, 263, 276): the chapters as a book, the next one
 * to write, earlier journeys as closed books, and the export. On the phone
 * only: the web says so.
 */
import { useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { chapterOfTribulation } from "@cultivation/rules";
import { bookText, holdsSoul } from "@cultivation/narrative";
import { useDeviceSetting } from "../../lib/device-setting";
import { localDateStamp, shareMarkdownFile } from "../../lib/export-file";
import { useStore } from "../../lib/store";
import { Button, C, Card, Note, Row, Screen, T, words } from "../../lib/ui";
import { CHAPTERS_HERE, PHONE_ONLY_TEXT, STORYTELLER_ON } from "./available";
import { BookReader, type Place } from "./reader";
import { useBooks, type Book } from "./shelf";
import { WriteCard } from "./write-card";

/** On Home. */
export function JournalButton() {
  return STORYTELLER_ON ? <Button label="Journal" kind="ghost" onPress={() => router.navigate("/journal")} /> : null;
}

/** On a Hall of Fame entry: the chapter that tells it. */
export function TaleLink({ tribulationId }: { tribulationId: string }) {
  const { state } = useStore();
  const week = chapterOfTribulation(state, tribulationId);
  if (week === null || !STORYTELLER_ON) return <T muted style={{ fontStyle: "italic" }}>No chapter tells it yet.</T>;
  if (!CHAPTERS_HERE) return <T muted style={{ fontStyle: "italic" }}>{PHONE_ONLY_TEXT}</T>;
  return <Button label={`Read its chapter, the week of ${week}`} kind="ghost" onPress={() => router.navigate({ pathname: "/journal", params: { week, tap: String(Date.now()) } })} />;
}

export function JournalScreen() {
  if (!CHAPTERS_HERE || !STORYTELLER_ON) {
    return (
      <Screen>
        <Card title="Journal">
          <T>{STORYTELLER_ON ? PHONE_ONLY_TEXT : "The storyteller hasn't arrived yet."}</T>
          <Button label="Back to Home" kind="ghost" onPress={() => router.navigate("/")} />
        </Card>
      </Screen>
    );
  }
  return <PhoneJournal />;
}

/** The place kept, and the newest chapter when it was: a newer one opens instead. */
type Kept = Place & { latest: string };

function PhoneJournal() {
  const books = useBooks();
  const { state } = useStore();
  const { week: asked, tap } = useLocalSearchParams<{ week?: string; tap?: string }>();
  const [kept, setKept] = useDeviceSetting<Kept | null>("journal_place", null);
  const [reading, setReading] = useState<{ journey: number; start: Place } | null>(null);
  // A link from the Hall opens its chapter, once for each tap.
  const [followed, setFollowed] = useState<string | null>(null);
  const mine = books?.find((b) => !b.closed);
  if (asked && tap && tap !== followed && mine) {
    setFollowed(tap);
    if (mine.chapters.some((c) => c.week === asked)) setReading({ journey: mine.journey, start: { week: asked, y: 0 } });
  }
  if (!books || !mine) return <Screen>{null}</Screen>;

  const open = reading ? books.find((b) => b.journey === reading.journey) : undefined;
  if (reading && open) {
    const latest = open.chapters.at(-1)!.week;
    return (
      <BookReader
        book={open}
        start={reading.start}
        onPlace={(p) => !open.closed && setKept({ ...p, latest })}
        onClose={() => setReading(null)}
      />
    );
  }
  const latest = mine.chapters.at(-1);
  const back = kept && latest && kept.latest === latest.week && mine.chapters.some((c) => c.week === kept.week) ? kept : null;
  // Told by the log, missing here: a new phone, or a lost folder (ruling 262).
  const lost = Object.keys(state.narrative.chapters).filter((w) => !mine.chapters.some((c) => c.week === w)).length;
  return (
    <Screen>
      <Card title="Journal" right={<T muted>{mine.chapters.length === 1 ? "1 chapter" : `${mine.chapters.length} chapters`}</T>}>
        {latest ? (
          <Button
            label={back ? `Go on reading: the week of ${back.week}` : `Open the latest: the week of ${latest.week}`}
            onPress={() => setReading({ journey: mine.journey, start: back ? { week: back.week, y: back.y } : { week: latest.week, y: 0 } })}
          />
        ) : (
          <T muted>Your novel has no chapters yet.</T>
        )}
        {lost > 0 ? <T muted>{`${lost === 1 ? "1 chapter was" : `${lost} chapters were`} written on another phone or lost: the log remembers, the text isn't here.`}</T> : null}
        <Button label="Back to Home" kind="ghost" onPress={() => router.navigate("/")} />
      </Card>
      <WriteCard />
      {mine.chapters.length > 0 ? (
        <Card title="Contents">
          {[...mine.chapters].reverse().map((c) => (
            <View key={c.week} style={{ gap: 4, borderTopWidth: 1, borderTopColor: C.border, paddingTop: 8 }}>
              <T style={{ fontWeight: "700", color: C.gold }}>{c.title}</T>
              <Row>
                <T muted>{`Week of ${c.week} · ${words(c.event.tone)}`}</T>
                <Button label="Read" kind="ghost" onPress={() => setReading({ journey: mine.journey, start: { week: c.week, y: 0 } })} />
              </Row>
            </View>
          ))}
          <ExportBook book={mine} title={`The Journey of ${state.narrative.daoName ?? state.name}`} />
        </Card>
      ) : null}
      {books.some((b) => b.closed) ? (
        <Card title="Closed books">
          <T muted>Your earlier journeys, read-only.</T>
          {books.filter((b) => b.closed).map((b) => (
            <View key={b.journey} style={{ gap: 6, borderTopWidth: 1, borderTopColor: C.border, paddingTop: 8 }}>
              <T>{`Journey ${b.journey}: ${b.chapters.length === 1 ? "1 chapter" : `${b.chapters.length} chapters`}, ${b.chapters[0]!.week} to ${b.chapters.at(-1)!.week}`}</T>
              <Button label={`Open journey ${b.journey}`} kind="ghost" onPress={() => setReading({ journey: b.journey, start: { week: b.chapters[0]!.week, y: 0 } })} />
              <ExportBook book={b} title={`Journey ${b.journey}`} />
            </View>
          ))}
        </Card>
      ) : null}
    </Screen>
  );
}

function ExportBook({ book, title }: { book: Book; title: string }) {
  const [warn, setWarn] = useState(false);
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null);
  const share = async () => {
    setWarn(false);
    const name = `cultivation-journal-${book.closed ? `journey-${book.journey}-` : ""}${localDateStamp()}.md`;
    try {
      await shareMarkdownFile(name, bookText(title, book.chapters, book.files));
      setNote({ text: `Exported ${name}.`, error: false });
    } catch (e) {
      setNote({ text: `Export failed: ${e instanceof Error ? e.message : String(e)}`, error: true });
    }
  };
  return (
    <>
      {warn ? (
        <>
          <T style={{ color: C.danger }}>Some chapters were written with your Soul path shared: they may tell of your heart demons. Whoever gets the file can read it.</T>
          <Row>
            <Button label="Export it anyway" kind="danger" onPress={() => void share()} />
            <Button label="Cancel" kind="ghost" onPress={() => setWarn(false)} />
          </Row>
        </>
      ) : (
        <Button label={book.closed ? "Export this book" : "Export my journal"} kind="ghost" onPress={() => (holdsSoul(book.chapters) ? setWarn(true) : void share())} />
      )}
      <Note text={note?.text ?? null} error={note?.error} />
    </>
  );
}
