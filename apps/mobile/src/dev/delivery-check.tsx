/**
 * The alert delivery check (ruling 232, amending 17 and 193): schedule a test
 * push and see how late the OS delivers it. Development builds only, in the
 * dev panel; check:release fails if it reaches a release bundle. Ruling 17's
 * battery prompt stays in Settings in release.
 */
import { useOptionalNotifications } from "../lib/notifications-context";
import { Button, Card, Row, T, when } from "../lib/ui";

export function DeliveryCheck() {
  const n = useOptionalNotifications();
  if (!n) {
    return (
      <Card title="Delivery check">
        <T muted>Alerts start after onboarding: finish it to test delivery.</T>
      </Card>
    );
  }
  const { permission, deliveries, sendTest } = n;
  return (
    <Card title="Delivery check">
      {permission === "unsupported" ? (
        <T muted>The web build lists coming pushes but can&apos;t schedule notifications.</T>
      ) : (
        <>
          <T muted>Permission: {permission}.</T>
          <Row>
            <Button label="Test in 1 min" kind="ghost" onPress={() => void sendTest(1)} disabled={permission !== "granted"} />
            <Button label="Test in 10 min" kind="ghost" onPress={() => void sendTest(10)} disabled={permission !== "granted"} />
          </Row>
          <T muted>Lock the phone after scheduling a test to see how late the OS delivers it (late = shown − scheduled):</T>
          {deliveries.length === 0 ? <T muted>No deliveries recorded yet.</T> : null}
          {deliveries.map((d) => (
            <T key={d.id} muted>
              {d.kind} · scheduled {when(d.scheduledFor)} · late {formatDelay(d.deliveredAt - d.scheduledFor)}
            </T>
          ))}
        </>
      )}
    </Card>
  );
}

function formatDelay(ms: number): string {
  const s = Math.round(ms / 1000);
  return Math.abs(s) < 120 ? `${s} s` : `${Math.round(s / 60)} min`;
}
