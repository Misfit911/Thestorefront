"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

export function ShopTheme() {
  const pathname = usePathname();
  useEffect(() => {
    const studio = pathname?.includes("/studio");
    if (studio) {
      document.documentElement.classList.remove("dark");
      return;
    }
    document.documentElement.classList.toggle("dark", window.localStorage.getItem("theme") !== "light");
  }, [pathname]);
  return null;
}
