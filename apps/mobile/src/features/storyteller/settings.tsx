/**
 * The storyteller's settings (rulings 265, 266, 280, 289): the Dao name, the
 * avatar the narration follows and what is shared are events; the server's
 * address and token stay in this phone's SecureStore.
 */
import { useEffect, useState } from "react";
import { AvatarChoice } from "@cultivation/schema";
import { unwrittenWeeks } from "@cultivation/rules";
import { useStore } from "../../lib/store";
import { Button, Card, Field, Note, Row, Segmented, T, Toggle, when, words } from "../../lib/ui";
import { CHAPTERS_HERE, PHONE_ONLY_TEXT, STORYTELLER_ON } from "./available";
import { WhatIsSent } from "./sent";
import { readCpuLimits, readServer, saveServer } from "./server";

type Message = { text: string; error: boolean } | null;

export function StorytellerSettings() {
  return STORYTELLER_ON ? (
    <>
      <StoryCard />
      <ServerCard />
    </>
  ) : null;
}

function StoryCard() {
  const { state, now, log } = useStore();
  const { sharing, daoName, avatar, chapters } = state.narrative;
  const [name, setName] = useState(daoName ?? "");
  const [note, setNote] = useState<Message>(null);
  const [preview, setPreview] = useState(false);
  const say = (r: { ok: true } | { ok: false; message: string }, text: string) => setNote(r.ok ? { text, error: false } : { text: r.message, error: true });
  const typed = name.trim() || null;
  const share = async (next: { body: boolean; soul: boolean }, what: string) => say(await log({ type: "StorytellerSharingSet", ...next }), what);
  const week = unwrittenWeeks(state, now).at(-1) ?? Object.keys(chapters).sort().at(-1) ?? null;
  return (
    <Card title="The storyteller">
      <T muted>Each week becomes a chapter of your own cultivation novel. Nothing here changes Qi, gold or progress.</T>
      <Field label={`Dao name (optional): the novel calls you this instead of ${state.name}`} value={name} onChangeText={setName} maxLength={64} autoCapitalize="words" />
      <Row>
        <Button
          label={typed === null && daoName !== null ? `Go back to ${state.name}` : "Take this Dao name"}
          kind="ghost"
          disabled={typed === daoName}
          onPress={() => void log({ type: "DaoNameSet", name: typed }).then((r) => say(r, typed ? `The novel will call you ${typed}.` : `The novel will call you ${state.name}.`))}
        />
      </Row>
      <T>Pick your desired avatar</T>
      <Segmented
        value={avatar ?? "none"}
        options={AvatarChoice.options.map((a) => ({ value: a, label: words(a) }))}
        onChange={(a) => a !== (avatar ?? "none") && void log({ type: "AvatarPicked", avatar: a }).then((r) => say(r, a === "none" ? "Narrated without pronouns, by name." : `Narrated as ${a === "male" ? "he" : "she"}.`))}
      />
      <T muted>It sets the narration&apos;s pronouns; none means by name only. The figure on Home stays the same for now.</T>
      <T>What the storyteller may read</T>
      <T muted>Your Main path is always part of the story. Body and Soul only while you share them; turning one off also leaves it out of what earlier chapters remember.</T>
      <Row>
        <Toggle label={`Body ${sharing.body ? "shared" : "private"}`} on={sharing.body} onChange={(body) => void share({ ...sharing, body }, body ? "Body is shared from the next chapter." : "Body is private again.")} />
        <Toggle label={`Soul ${sharing.soul ? "shared" : "private"}`} on={sharing.soul} onChange={(soul) => void share({ ...sharing, soul }, soul ? "Soul is shared from the next chapter, heart demons' names included." : "Soul is private again.")} />
      </Row>
      <Note text={note?.text ?? null} error={note?.error} />
      {week ? <Button label={preview ? "Hide it" : `See what would be sent for the week of ${week}`} kind="ghost" onPress={() => setPreview(!preview)} /> : null}
      {week && preview ? <WhatIsSent week={week} /> : null}
    </Card>
  );
}

function ServerCard() {
  const [url, setUrl] = useState("");
  const [token, setToken] = useState("");
  const [note, setNote] = useState<Message>(null);
  const [limits] = useState(readCpuLimits);
  const failed = (e: unknown) => setNote({ text: e instanceof Error ? e.message : String(e), error: true });
  useEffect(() => {
    readServer().then((s) => {
      setUrl(s.url);
      setToken(s.token);
    }, failed);
  }, []);
  if (!CHAPTERS_HERE) {
    return (
      <Card title="The storyteller's server">
        <T muted>{PHONE_ONLY_TEXT}</T>
      </Card>
    );
  }
  const save = () =>
    void saveServer({ url, token }).then((s) => {
      setUrl(s.url);
      setToken(s.token);
      setNote({ text: s.url && s.token ? "Saved in this phone's secure storage." : "Saved. Both are needed before a chapter can be written.", error: false });
    }, failed);
  return (
    <Card title="The storyteller's server">
      <T muted>Typed in here and kept only in this phone&apos;s secure storage: not in the app, the log, the export or the backup.</T>
      <Field label="Address (https://…)" value={url} onChangeText={setUrl} autoCapitalize="none" autoCorrect={false} keyboardType="url" />
      <Field label="Token" value={token} onChangeText={setToken} autoCapitalize="none" autoCorrect={false} secureTextEntry />
      <Button label="Save the address and token" kind="ghost" onPress={save} />
      <Note text={note?.text ?? null} error={note?.error} />
      {limits.length > 0 ? <T muted>{`The server hit its CPU limit ${limits.length} time${limits.length === 1 ? "" : "s"}, last ${when(limits.at(-1)!.at)}.`}</T> : null}
    </Card>
  );
}
