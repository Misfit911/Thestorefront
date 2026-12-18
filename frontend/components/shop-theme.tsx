"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

export function ShopTheme() {
  const pathname = usePathname();
  useEffect(() => {
    // Dark is the project default. Only switch to light when the user explicitly chose it.
    const light = window.localStorage.getItem("theme") === "light";
    document.documentElement.classList.toggle("dark", !light);
  }, [pathname]);
  return null;
}
