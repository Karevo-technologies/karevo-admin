"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError } from "./api";

type Settled<T> = {
  fetcher: () => Promise<T>;
  version: number;
  data?: T;
  error: ApiError | null;
};

/**
 * Minimal fetch hook. `fetcher` must be stable (wrap it in useCallback); pass
 * null to skip fetching. `loading` is true until the current fetcher/version
 * has settled, so switching fetchers never flashes stale "empty" UI.
 */
export function useApi<T>(fetcher: (() => Promise<T>) | null) {
  const [settled, setSettled] = useState<Settled<T> | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!fetcher) return;
    let cancelled = false;
    fetcher()
      .then((data) => {
        if (!cancelled) setSettled({ fetcher, version, data, error: null });
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        const error = e instanceof ApiError ? e : new ApiError(0, "ERROR", "Something went wrong.");
        setSettled({ fetcher, version, error });
      });
    return () => {
      cancelled = true;
    };
  }, [fetcher, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const current = !!fetcher && settled?.fetcher === fetcher;
  return {
    // Keep showing the last data during a reload of the same fetcher.
    data: current ? settled?.data : undefined,
    error: current && settled?.version === version ? settled.error : null,
    loading: !!fetcher && !(current && settled?.version === version),
    reload,
  };
}
