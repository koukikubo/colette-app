"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { AppearanceProvider } from "@/features/appearance/AppearanceProvider";
import { HelpCenter } from "@/features/help/components/HelpCenter";
import { AuthProvider } from "@/features/staff-auth/providers/AuthProvider";

export function AppProviders({ children }: { children: ReactNode }) {
  if (usePathname() === "/book") return children;

  return (
    <AppearanceProvider>
      <AuthProvider>
        {children}
        <HelpCenter />
      </AuthProvider>
    </AppearanceProvider>
  );
}
