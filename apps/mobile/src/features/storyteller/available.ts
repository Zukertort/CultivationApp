import { Platform } from "react-native";
import { BUILD } from "../../lib/build-info";

/**
 * Whether the storyteller shows in this build. Release builds wait for a paid
 * provider, chosen by the blind test after its data policy is approved
 * (rulings 273, 289): then this becomes true.
 */
const IN_RELEASE = false;

export const STORYTELLER_ON = IN_RELEASE || BUILD.variant !== "release";
/** Chapters are written and read on the phone only (ruling 262). */
export const CHAPTERS_HERE = Platform.OS !== "web";
export const PHONE_ONLY_TEXT = "Chapter reading is only available on your phone.";
