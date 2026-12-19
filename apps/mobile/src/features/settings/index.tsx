/** The Settings tab: alerts (reminder, quiet hours), the log export, a new journey and this build's versions. */
import { buildLabel } from "../../lib/build-info";
import { Screen, T } from "../../lib/ui";
import { ExportCard, NewJourneyCard } from "./data";
import { SoundSettings } from "../sound";
import { StorytellerSettings } from "../storyteller";
import { NotificationSettings } from "./notifications";

export function SettingsScreen() {
  return (
    <Screen>
      <NotificationSettings />
      <SoundSettings />
      <StorytellerSettings />
      <ExportCard />
      <NewJourneyCard />
      <T muted>{buildLabel()}</T>
    </Screen>
  );
}
