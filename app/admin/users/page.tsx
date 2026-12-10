import { AddUserForm } from "@/components/admin/AddUserForm";
import { Page } from "@/components/admin/Page";
import { UsersDirectory } from "@/components/admin/UsersDirectory";
import { requireAdmin } from "@/lib/guard";
import { adminEmails } from "@/lib/server-config";
import { listRecentLogins } from "@/lib/login-log";
import { listUsers } from "@/lib/users";

export const metadata = { title: "Users · One Transind" };

export default function Users() {
  return (
    <Page
      title="Users & permissions"
      description="Manage who can sign in with Microsoft Entra and choose which executive modules each person can open."
    >
      <Rows />
    </Page>
  );
}

async function Rows() {
  await requireAdmin();
  const [users, admins, logins] = await Promise.all([listUsers(), adminEmails(), listRecentLogins()]);
  return (
    <div className="space-y-6">
      <AddUserForm />
      <UsersDirectory admins={admins} users={users} />
      <section>
        <h2 className="mb-2 text-sm font-semibold">Recent sign-ins</h2>
        <table className="w-full text-left text-sm">
          <thead><tr><th className="py-1">Email</th><th>IP address</th><th>Time</th></tr></thead>
          <tbody>
            {logins.map((login) => (
              <tr key={`${login.email}-${login.at}`} className="border-t">
                <td className="py-1">{login.email}</td><td>{login.ip ?? ""}</td><td>{login.at.slice(0, 19)}</td>
              </tr>
            ))}
            {logins.length === 0 && <tr><td className="py-1 text-muted-foreground" colSpan={3}>No sign-ins recorded yet.</td></tr>}
          </tbody>
        </table>
      </section>
    </div>
  );
}
