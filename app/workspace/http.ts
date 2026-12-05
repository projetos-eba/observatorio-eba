export class WorkspaceRequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "WorkspaceRequestError";
  }
}

export const accessDenied = (error: WorkspaceRequestError | undefined) =>
  error?.status === 401 || error?.status === 403;

export function workspaceError(error: unknown, fallback: string) {
  return error instanceof WorkspaceRequestError ? error : new WorkspaceRequestError(fallback, 0);
}

export async function requestWorkspace<T>(url: string, fallback: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: "no-store", ...init });
  const body = await response.json().catch(() => undefined) as unknown;
  if (!response.ok) {
    const detail = body && typeof body === "object" && "error" in body && typeof body.error === "string"
      ? body.error : fallback;
    throw new WorkspaceRequestError(detail, response.status);
  }
  if (!body || typeof body !== "object") throw new WorkspaceRequestError(fallback, response.status);
  return body as T;
}

export function writeWorkspace<T>(url: string, payload: unknown, fallback: string, method = "POST") {
  return requestWorkspace<T>(url, fallback, {
    method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
  });
}
