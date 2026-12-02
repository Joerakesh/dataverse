import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getCurrentAccount } from "@/src/lib/auth";
import EventMailer from "@/src/components/EventMailer";

export const instant = false;
export const metadata = {
  title: "Event Mailer | DATAVERSE 2K26",
  robots: { index: false, follow: false },
};

export default async function EventMailerPage() {
  await connection();
  const current = await getCurrentAccount();
  if (!current || current.accountType !== "admin") redirect("/admin/login");
  const permissions = current.account.permissions ?? [];
  if (current.account.role !== "superadmin" && !permissions.includes("*") && !permissions.includes("mailer:send")) {
    redirect("/admin");
  }
  return <EventMailer admin={{
    name: current.account.name,
    email: current.account.email,
    role: current.account.role,
    permissions,
  }}/>;
}
