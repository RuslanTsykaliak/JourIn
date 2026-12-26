"use client";

import { SessionProvider } from "next-auth/react";
import { SessionCheck } from "@/modules/identity/ui/SessionCheck";

export default function ClientProviders({ children }: { children: React.ReactNode }) {
  // Never the setting without SessionCheck: then nobody notices that another account signed in in another tab.
  return (
    <SessionProvider refetchOnWindowFocus={false}>
      <SessionCheck />
      {children}
    </SessionProvider>
  );
}
