/**
 * DEV ONLY. The storyteller's test bench (Roadmap 6a): the server's address
 * and token, kept in SecureStore and never in the build (ruling 280); the
 * exact text that would leave the phone for the last finished week; and, for
 * a scenario, the chapter the test server writes from it. Nothing is saved
 * and no event is logged: the Journal comes with Roadmap 8. A real log is
 * never sent to a test-only provider (rulings 273, 276).
 */
import { useEffect, useState } from "react";
import { Platform } from "react-native";
import { useSQLiteContext } from "expo-sqlite";
import { ChapterTone } from "@cultivation/schema";
import { periodKey, weekMonday } from "@cultivation/rules";
import { buildRequest, checkAnswer, isCpuLimit, privateTerms, weekPrompt } from "@cultivation/narrative";
import { openChronicle } from "../lib/chronicle";
import { now as clockNow } from "../lib/clock";
import { useJourney } from "../lib/journey";
import { useStore } from "../lib/store";
import { Button, Card, Field, Note, Row, Segmented, T, Toggle, when, words } from "../lib/ui";
import { noteCpuLimit, readCpuLimits } from "./loader";

const KEYS = { url: "storyteller_url", token: "storyteller_token" } as const;

/** Loaded on use: a development build from before expo-secure-store has no native side for it. */
async function secure(): Promise<typeof import("expo-secure-store")> {
  if (Platform.OS === "web") throw new Error("Only on the phone: the browser has no secure storage.");
  try {
    return await import("expo-secure-store");
  } catch {
    throw new Error("This development build has no secure storage yet: install a new one.");
  }
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function Storyteller() {
  const db = useSQLiteContext();
  const { dbName } = useJourney();
  const { events, state } = useStore();
  const [url, setUrl] = useState("");
  const [token, setToken] = useState("");
  const [sharing, setSharing] = useState(state.narrative.sharing);
  const [tone, setTone] = useState<(typeof ChapterTone.options)[number]>("heroic");
  const [shown, setShown] = useState<string | null>(null);
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [limits, setLimits] = useState<{ at: number; status: number }[]>([]);

  useEffect(() => {
    void readCpuLimits().then(setLimits, () => undefined);
  }, []);

  useEffect(() => {
    if (Platform.OS === "web") return;
    void secure()
      .then(async (s) => {
        setUrl((await s.getItemAsync(KEYS.url)) ?? "");
        setToken((await s.getItemAsync(KEYS.token)) ?? "");
      })
      .catch((e: unknown) => setNote({ text: message(e), error: true }));
  }, []);

  const run = async (f: () => Promise<string>) => {
    setBusy(true);
    setNote(null);
    try {
      setNote({ text: await f(), error: false });
    } catch (e) {
      setNote({ text: message(e), error: true });
    } finally {
      setBusy(false);
    }
  };

  const save = () =>
    run(async () => {
      const s = await secure();
      await s.setItemAsync(KEYS.url, url.trim());
      await s.setItemAsync(KEYS.token, token.trim());
      return "Saved in this phone's secure storage.";
    });

  const build = async () => {
    const chronicle = await openChronicle(db, dbName);
    const week = periodKey("week", clockNow(), state.tzOffsetMinutes) - 1;
    if (state.narrative.startedAt === null || periodKey("week", state.narrative.startedAt, state.tzOffsetMinutes) > week) throw new Error("No week of this journey has ended yet.");
    return { chronicle, week, ...buildRequest({ events, week, tone, source: chronicle.source, sharing }) };
  };

  const preview = () =>
    run(async () => {
      const { request, week, chronicle } = await build();
      setShown(weekPrompt(request));
      return `The week of ${weekMonday(week)}, a ${chronicle.source} log, for ${chronicle.dir}. Nothing was sent.`;
    });

  /** The body, unless Cloudflare stopped the Worker for its CPU: that is noted, status only (ruling 287). */
  const read = async (res: Response): Promise<string> => {
    const body = await res.text();
    if (!isCpuLimit(res.status, body)) return body;
    await noteCpuLimit(res.status);
    setLimits(await readCpuLimits());
    throw new Error(`The server hit its CPU limit (${res.status}). Noted below; ask again.`);
  };

  const ask = () =>
    run(async () => {
      const { request } = await build();
      const base = url.trim().replace(/\/+$/, "");
      if (!/^https:\/\//.test(base)) throw new Error("The server's address starts with https://");
      const headers = { authorization: `Bearer ${token.trim()}`, "content-type": "application/json" };
      const info = await fetch(`${base}/v1/provider`, { headers });
      const about = await read(info);
      if (!info.ok) throw new Error(`The server answered ${info.status}.`);
      const provider = JSON.parse(about) as { provider: string; model: string; testOnly: boolean };
      if (provider.testOnly && request.source !== "test") throw new Error(`Not sent: ${provider.provider} is for test data only and this is your real log.`);
      const res = await fetch(`${base}/v1/chapter`, { method: "POST", headers, body: JSON.stringify(request) });
      const body = await read(res);
      if (!res.ok) throw new Error(`The server answered ${res.status}: ${body.slice(0, 200)}`);
      const out = JSON.parse(body) as { answer: string };
      const checked = checkAnswer({ answer: out.answer, request, terms: privateTerms(events) });
      if (!checked.ok) throw new Error(`Refused by the phone's check: ${checked.problems.map((p) => `${p.code} (${p.detail})`).join("; ")}`);
      setShown(checked.chapter);
      return `Written by ${provider.model}, and passed the phone's check. Not saved.`;
    });

  return (
    <Card title="Storyteller (test server)">
      <T muted>The preview is everything that would leave this phone for last week&apos;s chapter. Your real log is never sent to a test provider.</T>
      <Field label="Server address" value={url} onChangeText={setUrl} autoCapitalize="none" autoCorrect={false} keyboardType="url" />
      <Field label="Server token" value={token} onChangeText={setToken} autoCapitalize="none" autoCorrect={false} secureTextEntry />
      <Button label="Save address and token" kind="ghost" onPress={() => void save()} disabled={busy} />
      <Segmented value={tone} options={ChapterTone.options.map((t) => ({ value: t, label: words(t) }))} onChange={setTone} />
      <Row>
        <Toggle label="Body" on={sharing.body} onChange={(body) => setSharing({ ...sharing, body })} />
        <Toggle label="Soul" on={sharing.soul} onChange={(soul) => setSharing({ ...sharing, soul })} />
        <Button label="Preview" kind="ghost" onPress={() => void preview()} disabled={busy || !state.created} />
        <Button label={busy ? "Working…" : "Ask for the chapter"} onPress={() => void ask()} disabled={busy || !state.created || !url.trim() || !token.trim()} />
      </Row>
      <Note text={note?.text ?? null} error={note?.error} />
      {limits.length ? <T muted>{`Server CPU limit hit ${limits.length} times, last ${when(limits.at(-1)!.at)} (${limits.at(-1)!.status}).`}</T> : null}
      {shown ? <T style={{ fontSize: 13, lineHeight: 19 }}>{shown}</T> : null}
    </Card>
  );
}
