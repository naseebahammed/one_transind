import { redirect } from "next/navigation";

// /v2 opens the Trading & Distribution dashboard directly, as the old HTML version did. The target page checks the sign-in.
export default function Page() {
  redirect("/v2/trading-distribution");
}
