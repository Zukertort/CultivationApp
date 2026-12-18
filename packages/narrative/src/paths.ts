/** The three paths as the storyteller's permissions see them (ruling 265): Main always, Body and Soul per toggle. */
export type Path = "main" | "body" | "soul";

export interface Sharing {
  body: boolean;
  soul: boolean;
}

export const isShared = (path: Path, sharing: Sharing): boolean => path === "main" || sharing[path];
export const allShared = (paths: readonly Path[], sharing: Sharing): boolean => paths.every((p) => isShared(p, sharing));

export const readable = (id: string): string => id.replace(/_/g, " ");

const REALM_NAMES: Record<string, string> = { core_formation: "Golden Core" };
/** A realm's name in the chronicle: the bible's, where Core Formation's breakthrough forms the Golden Core. */
export const realmName = (realm: string): string => REALM_NAMES[realm] ?? readable(realm).replace(/\b\w/g, (c) => c.toUpperCase());

/** A local calendar day, YYYY-MM-DD. */
export const localDate = (at: number, tzOffsetMinutes: number): string => new Date(at + tzOffsetMinutes * 60_000).toISOString().slice(0, 10);
