import { API_BASE, ApiError } from "./api";

// Exports of a full year can take a while to stream; the 20 s apiFetch timeout would cut them off.
const DOWNLOAD_TIMEOUT_MS = 120_000;

/**
 * Downloads a file from the API with the login cookie and saves it under the server's file name.
 * A bare <a href> could not show a 400/401 message and loses the cookie when the API is on another origin.
 */
export async function downloadFile(endpoint: string, fallbackName: string): Promise<void> {
  const url = `${API_BASE}${endpoint.startsWith("/") ? endpoint : `/${endpoint}`}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DOWNLOAD_TIMEOUT_MS);
  const timedOut = () => new ApiError(0, "The download took too long. Try a shorter date range.");

  try {
    let res: Response;
    try {
      res = await fetch(url, { credentials: "include", signal: controller.signal });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") throw timedOut();
      throw new ApiError(0, "Can't reach the server. Check your connection and try again.");
    }

    if (!res.ok) {
      const json = (await res.json().catch(() => null)) as { message?: string; errors?: Record<string, string[]> } | null;
      if (res.status === 401) window.dispatchEvent(new Event("auth:unauthorized"));
      throw new ApiError(res.status, json?.message || "Could not download the file", json?.errors ?? {});
    }

    let blob: Blob;
    try {
      blob = await res.blob();
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") throw timedOut();
      // The server destroys the stream when it fails part-way, so a half file is never saved.
      throw new ApiError(0, "The download was interrupted. Please try again.");
    }

    const name = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] || fallbackName;
    const href = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = href;
    a.download = name;
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    a.remove();
    // Some browsers start reading the blob only after click() returns.
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  } finally {
    clearTimeout(timer);
  }
}
