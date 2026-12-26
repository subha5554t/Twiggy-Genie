"use client";

import type { ReactNode } from "react";
import { AppProvider } from "./AppProvider";
import { MotionProvider } from "./MotionProvider";
import { Header } from "@/components/layout/Header";
import { CursorRing } from "@/components/ui/CursorRing";

export function Providers({ children }: { children: ReactNode }) {
  return (
    <MotionProvider>
      <AppProvider>
        <Header />
        {children}
        <CursorRing />
      </AppProvider>
    </MotionProvider>
  );
}
