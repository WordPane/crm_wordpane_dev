"use client";

import { ThemeProvider as NextThemesProvider } from "next-themes";
import type { ReactNode } from "react";

/** Tema claro/escuro/sistema, lembrado no navegador (classe .dark no <html>). */
export function ThemeProvider({ children }: { children: ReactNode }) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="light"
      enableSystem
      disableTransitionOnChange
      storageKey="wp-theme"
    >
      {children}
    </NextThemesProvider>
  );
}
