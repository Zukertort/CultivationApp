import { Platform } from "react-native";

/** Chapters are written and read on the phone only (ruling 262). */
export const CHAPTERS_HERE = Platform.OS !== "web";
export const PHONE_ONLY_TEXT = "Chapter reading is only available on your phone.";
