"use server";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/guard";
import { runMailImport } from "@/lib/mail-import";

/** The "Check mail now" button: loads every new mailed report, marks fully loaded mails read, then redraws the page. */
export async function checkMailNow() {
  await requireAdmin("upload");
  await runMailImport(true);
  revalidatePath("/admin");
  revalidatePath("/admin/mail-import");
  revalidatePath("/admin/activity");
}
