import type { ReactNode } from "react";
import { ReadingVisit } from "@/components/ReadingVisit";
import { loadConfig } from "@/config";

export default function ReadingLayout({ children }: { children: ReactNode }) {
  const config = loadConfig();
  return (
    <>
      {config.flags.enableBeforeYouAgree && !config.demoMode && (
        <ReadingVisit />
      )}
      {children}
    </>
  );
}
