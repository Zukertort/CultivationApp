/**
 * Hands a file to the user: on a phone, written to the cache and opened
 * in the share sheet (save it to Drive, Files, email…); on the web, a
 * download. Nothing is uploaded by the app itself.
 */
import { Platform } from "react-native";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";

/** The device's local date, "2026-12-05", for file names. */
export function localDateStamp(at: number = Date.now()): string {
  const d = new Date(at);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export const shareJsonFile = (name: string, json: string): Promise<void> => shareFile(name, json, "application/json", "public.json");
export const shareMarkdownFile = (name: string, text: string): Promise<void> => shareFile(name, text, "text/markdown", "net.daringfireball.markdown");

async function shareFile(name: string, text: string, mimeType: string, uti: string): Promise<void> {
  if (Platform.OS === "web") {
    const url = URL.createObjectURL(new Blob([text], { type: mimeType }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return;
  }
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  await file.write(text);
  if (!(await Sharing.isAvailableAsync())) throw new Error("Sharing isn't available on this device.");
  await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: name, UTI: uti });
}
