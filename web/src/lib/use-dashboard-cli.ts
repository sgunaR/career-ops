"use client";

import { useCallback, useEffect, useState } from "react";
import { persistCliId, resolveCliId } from "@/lib/saved-cli";
import { subscribeConfig } from "@/lib/config-events.mjs";

type CliRow = { id: string; name: string; installed?: boolean };

export function useDashboardCli() {
  const [cliId, setCliIdState] = useState<string | null>(null);
  const [envCli, setEnvCli] = useState<string | null>(null);
  const [clis, setClis] = useState<CliRow[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch("/api/clis");
      const d = (await r.json()) as { clis?: CliRow[]; remembered?: string | null };
      setClis(Array.isArray(d.clis) ? d.clis : []);
      setEnvCli(typeof d.remembered === "string" ? d.remembered : null);
      const id = await resolveCliId();
      setCliIdState(id);
    } catch {
      setCliIdState(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    return subscribeConfig(window, () => {
      void refresh();
    });
  }, [refresh]);

  const setCliId = useCallback((id: string) => {
    persistCliId(id);
    setCliIdState(id);
  }, []);

  const installed = clis.filter((c) => c.installed);

  return { cliId, envCli, clis, installed, setCliId, loading, refresh };
}