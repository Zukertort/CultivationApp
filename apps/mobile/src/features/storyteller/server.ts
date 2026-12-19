/**
 * The storyteller's server as this phone knows it (rulings 280, 287, 289):
 * its address and token, typed in and kept in SecureStore, never in the
 * build; one request with the long wait a chapter needs; and the times the
 * Worker hit its CPU limit, which only the caller can note.
 */
import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import { File, Paths } from "expo-file-system";
import { ANSWER_TIMEOUT_MS, NoAnswer } from "@cultivation/narrative";

const KEYS = { url: "storyteller_url", token: "storyteller_token" } as const;

export interface ServerSettings {
  url: string;
  token: string;
}

export async function readServer(): Promise<ServerSettings> {
  if (Platform.OS === "web") return { url: "", token: "" };
  return { url: (await SecureStore.getItemAsync(KEYS.url)) ?? "", token: (await SecureStore.getItemAsync(KEYS.token)) ?? "" };
}

/** Saves both, trimmed; the address must be https, since the token and the week's facts travel over it. */
export async function saveServer(s: ServerSettings): Promise<ServerSettings> {
  if (Platform.OS === "web") throw new Error("Only on the phone: the browser has no secure storage.");
  const clean = { url: s.url.trim().replace(/\/+$/, ""), token: s.token.trim() };
  if (clean.url && !/^https:\/\/[^\s/]+/.test(clean.url)) throw new Error("The server's address starts with https://");
  await SecureStore.setItemAsync(KEYS.url, clean.url);
  await SecureStore.setItemAsync(KEYS.token, clean.token);
  return clean;
}

/** One request; `NoAnswer` when none comes back in time. */
export async function sendToServer(s: ServerSettings, path: string, body?: string, signal?: AbortSignal): Promise<{ status: number; body: string }> {
  const abort = new AbortController();
  let late = false;
  const timer = setTimeout(() => {
    late = true;
    abort.abort();
  }, ANSWER_TIMEOUT_MS);
  const stop = () => abort.abort();
  signal?.addEventListener("abort", stop);
  try {
    const res = await fetch(`${s.url}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { authorization: `Bearer ${s.token}`, ...(body === undefined ? {} : { "content-type": "application/json" }) },
      ...(body === undefined ? {} : { body }),
      signal: abort.signal,
    });
    return { status: res.status, body: await res.text() };
  } catch {
    throw new NoAnswer(late ? "timeout" : "network");
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", stop);
  }
}

export interface CpuLimit {
  at: number;
  status: number;
}

// A file of its own: scenarios and new journeys come and go, and the backup rules leave it out.
const limitsFile = () => new File(Paths.document, "storyteller-cpu-limits.json");

export function readCpuLimits(): CpuLimit[] {
  if (Platform.OS === "web") return [];
  try {
    const f = limitsFile();
    return f.exists ? (JSON.parse(f.textSync()) as CpuLimit[]) : [];
  } catch {
    return [];
  }
}

/** The time and the status only (ruling 287). */
export function noteCpuLimit(status: number): void {
  if (Platform.OS === "web") return;
  const all = [...readCpuLimits(), { at: Date.now(), status }].slice(-100);
  const f = limitsFile();
  if (!f.exists) f.create();
  f.writeSync(JSON.stringify(all));
}
