"use client";

import { useEffect, useState } from "react";
import { accessDenied, requestWorkspace, workspaceError, type WorkspaceRequestError } from "./http";

type QueryResult<T> = {
  url: string;
  revision: number;
  successful?: { url: string; data: T };
  error?: WorkspaceRequestError;
};

export function useWorkspaceQuery<T>(url: string, fallback: string) {
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<QueryResult<T>>();
  const current = state?.url === url && state.revision === revision ? state : undefined;

  useEffect(() => {
    if (!url) return;
    const abort = new AbortController();
    const timer = window.setTimeout(() => {
      if (abort.signal.aborted) return;
      setState((prior) => ({ url, revision, error: workspaceError(null, fallback), successful: prior?.successful }));
      abort.abort();
    }, 20_000);
    requestWorkspace<T>(url, fallback, { signal: abort.signal }).then((data) => {
      if (!abort.signal.aborted) setState({ url, revision, successful: { url, data } });
    }).catch((problem: unknown) => {
      const error = workspaceError(problem, fallback);
      if (!abort.signal.aborted) setState((prior) => ({
        url, revision, error, successful: accessDenied(error) ? undefined : prior?.successful,
      }));
    }).finally(() => clearTimeout(timer));
    return () => { clearTimeout(timer); abort.abort(); };
  }, [url, fallback, revision]);

  return {
    data: url && state?.successful?.url === url ? state.successful.data : undefined,
    previous: state?.successful?.data,
    error: current?.error,
    loading: !!url && !current,
    refresh: () => setRevision((value) => value + 1),
    reset: () => { setState(undefined); setRevision((value) => value + 1); },
  };
}
