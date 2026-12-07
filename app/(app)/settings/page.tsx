import { getCurrentUser, hasRole } from "@/lib/auth";
import { getSettings } from "@/lib/db/settings";
import { SettingsForm } from "./settings-form";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const [user, settings] = await Promise.all([getCurrentUser(), getSettings()]);
  return (
    <SettingsForm
      initial={settings}
      canEdit={hasRole(user, "editor")}
      isAdmin={hasRole(user, "admin")}
    />
  );
}
