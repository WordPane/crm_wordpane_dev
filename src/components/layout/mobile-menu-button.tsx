"use client";

import { Menu } from "lucide-react";

import { Button } from "@/components/ui/button";
import { SheetTrigger } from "@/components/ui/sheet";

export function MobileMenuButton() {
  return (
    <SheetTrigger render={<Button variant="ghost" size="icon" className="lg:hidden" aria-label="Abrir menu" />}>
      <Menu />
    </SheetTrigger>
  );
}
