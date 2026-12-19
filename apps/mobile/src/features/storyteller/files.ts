/**
 * The chronicle's folders on this phone (rulings 262, 276), behind the
 * interface the narrative package works with. The web has none: it never
 * writes or shows chapters.
 */
import { Platform } from "react-native";
import { Directory, File, Paths } from "expo-file-system";
import { chronicleIdentity, type ShelfFiles } from "@cultivation/narrative";
import type { OpenChronicle } from "../../lib/chronicle";

const TMP = ".tmp";

function folder(dir: Directory): ShelfFiles {
  return {
    list: () => (dir.exists ? dir.list().flatMap((f) => (f instanceof File && !f.name.endsWith(TMP) ? [f.name] : [])) : []),
    read: (name) => {
      const f = new File(dir, name);
      return f.exists ? f.textSync() : null;
    },
    write: (name, text) => {
      if (!dir.exists) dir.create({ intermediates: true });
      // Written whole beside it first: a full disk or a kill leaves the old file, or none. The Sync calls matter: plain
      // write() and move() return promises, and the next step must find the last one done.
      const tmp = new File(dir, name + TMP);
      if (tmp.exists) tmp.delete();
      tmp.create();
      tmp.writeSync(text);
      const old = new File(dir, name);
      if (old.exists) old.delete();
      tmp.moveSync(old);
    },
  };
}

/** A journey's folder, the open one's unless another is named; null on the web. */
export function shelfFiles(c: OpenChronicle, journey = c.journey): ShelfFiles | null {
  if (Platform.OS === "web") return null;
  return folder(new Directory(Paths.document, chronicleIdentity({ database: c.database, logId: c.logId, journey }).dir));
}
