import { AccountsList } from "@/components/admin/AccountsList";
import { Page } from "@/components/admin/Page";
import { listAccounts } from "@/lib/accounts";

export default function Accounts() {
  return <Page title="Chart of accounts" description="Manage main account groups and sub-ledger accounts used in P&L uploads and manual entry."><Rows /></Page>;
}

async function Rows() {
  return <AccountsList rows={await listAccounts()} />;
}
