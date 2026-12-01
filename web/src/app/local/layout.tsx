import type { ReactNode } from "react";
import { LocalLayoutFrame } from "@/components/local-tools/local-layout-frame";

export default function LocalLayout({ children }: { children: ReactNode }) {
  return <LocalLayoutFrame>{children}</LocalLayoutFrame>;
}