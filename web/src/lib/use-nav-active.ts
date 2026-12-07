"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { isActivePath } from "@/lib/nav-items";

/**
 * Nav active state after mount — avoids hydration mismatches when the RSC payload
 * and the client router briefly disagree on pathname (or after HMR nav changes).
 */
export function useNavActive(href: string): boolean {
  const pathname = usePathname();
  const [active, setActive] = useState(false);
  useEffect(() => {
    setActive(isActivePath(href, pathname));
  }, [href, pathname]);
  return active;
}