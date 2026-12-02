import { Suspense } from "react";
import { AskAI } from "@/components/AskAI";

// Synchronous layout shared by all /v2 pages so Ask AI floats above every v2 dashboard
// outside the light-themed .v2td container (keeping its default dark theme variables).
export default function V2Layout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <Suspense fallback={null}>
        <AskAI variant="v2" />
      </Suspense>
    </>
  );
}
