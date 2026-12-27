"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Check, Copy } from "lucide-react";
import { useApp } from "@/components/providers/AppProvider";

function legacyCopy(text: string): boolean {
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.top = "0";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  document.body.removeChild(area);
  return ok;
}

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the selection-based copy below.
  }
  return legacyCopy(text);
}

const SETUP_STEPS = [
  "Open your assistant’s connectors or MCP server settings.",
  "Paste the Server URL above and choose Bearer token authentication.",
  "Paste your one-time token and save. Your assistant can now fill your tiffin, and you confirm every order here.",
] as const;

const MCP_TOOLS = [
  "search_restaurants",
  "get_menu",
  "add_to_cart",
  "view_cart",
  "preview_order",
  "place_order",
  "track_order",
  "cancel_order",
] as const;

function formatExpiry(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export function ConnectView({ serverUrl }: { serverUrl: string }) {
  const { hydrated, userEmail } = useApp();
  const [token, setToken] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [copied, setCopied] = useState<"url" | "token" | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);
  const urlTimer = useRef<number | null>(null);
  const tokenTimer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (urlTimer.current !== null) window.clearTimeout(urlTimer.current);
      if (tokenTimer.current !== null) window.clearTimeout(tokenTimer.current);
    };
  }, []);

  async function handleCopy(text: string, target: "url" | "token") {
    const ok = await copyToClipboard(text);
    if (!ok) {
      setCopyError("Copy didn't work in this browser. Select the text and copy it manually.");
      return;
    }
    setCopyError(null);
    setCopied(target);
    if (target === "url") {
      if (urlTimer.current !== null) window.clearTimeout(urlTimer.current);
      urlTimer.current = window.setTimeout(() => {
        setCopied((current) => (current === "url" ? null : current));
        urlTimer.current = null;
      }, 2000);
    } else {
      if (tokenTimer.current !== null) window.clearTimeout(tokenTimer.current);
      tokenTimer.current = window.setTimeout(() => {
        setCopied((current) => (current === "token" ? null : current));
        tokenTimer.current = null;
      }, 2000);
    }
  }

  async function handleCreateToken(event?: FormEvent) {
    event?.preventDefault();
    if (token || creating || !userEmail) return;
    setCreating(true);
    setTokenError(null);
    setCopyError(null);
    try {
      const res = await fetch("/api/tokens", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
      });
      const data = (await res.json().catch(() => null)) as
        | { token?: unknown; expiresAt?: unknown; error?: unknown }
        | null;
      if (!res.ok || typeof data?.token !== "string") {
        setTokenError(
          typeof data?.error === "string"
            ? data.error
            : "Could not create a token right now. Please try again.",
        );
        return;
      }
      setToken(data.token);
      setExpiresAt(typeof data.expiresAt === "string" ? data.expiresAt : null);
    } catch {
      setTokenError("Could not reach the server. Check your connection and try again.");
    } finally {
      setCreating(false);
    }
  }

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-2xl px-md py-2xl md:px-2xl"
    >
      <div>
        <h1 className="mb-sm font-headline text-headline-lg-mobile text-on-surface md:text-headline-lg">
          Connect your assistant
        </h1>
        <p className="max-w-prose text-body-md text-on-surface-variant">
          Link Twiggy Genie to your desktop or terminal assistant so it can search menus and
          prepare a tiffin using your saved dietary rules. Orders still require your final
          confirmation in the app.
        </p>
      </div>

      <section className="flex flex-col gap-sm border-b border-outline pb-xl">
        <label htmlFor="server-url" className="text-label-lg text-on-surface">
          Server URL
        </label>
        <div className="flex flex-col gap-sm sm:flex-row">
          <input
            id="server-url"
            type="text"
            readOnly
            value={serverUrl}
            onFocus={(event) => event.currentTarget.select()}
            className="min-h-[48px] flex-1 rounded-input border border-outline bg-surface-steel px-md font-mono text-body-md text-on-surface"
          />
          <button
            type="button"
            onClick={() => handleCopy(serverUrl, "url")}
            className="btn btn-secondary min-h-[48px] shrink-0 gap-sm px-lg"
          >
            {copied === "url" ? (
              <Check aria-hidden="true" strokeWidth={1.5} className="h-4 w-4 text-primary" />
            ) : (
              <Copy aria-hidden="true" strokeWidth={1.5} className="h-4 w-4" />
            )}
            {copied === "url" ? "Copied URL" : "Copy URL"}
          </button>
        </div>
        <p className="text-body-sm text-on-surface-variant">
          Live MCP endpoint over Streamable HTTP. Every request must send{" "}
          <code className="font-mono text-on-surface">Authorization: Bearer &lt;token&gt;</code>.
          Missing or invalid tokens get HTTP 401.
        </p>
        <div className="flex flex-col gap-xs rounded-input border border-outline bg-surface-steel p-md">
          <span className="text-label-sm font-semibold text-on-surface">8 tools</span>
          <div className="flex flex-wrap gap-x-md gap-y-xs">
            {MCP_TOOLS.map((tool) => (
              <code key={tool} className="font-mono text-body-sm text-on-surface-variant">
                {tool}
              </code>
            ))}
          </div>
        </div>
      </section>

      <section className="flex flex-col gap-md border-b border-outline pb-xl">
        <div>
          <h2 className="font-headline text-headline-md text-on-surface">Personal access token</h2>
          <p className="mt-xs text-body-sm text-on-surface-variant">
            Shown once after creation. Store it in your assistant settings.
          </p>
        </div>

        {hydrated && !userEmail ? (
          <p className="rounded-input border border-outline bg-surface-steel p-md text-body-sm text-on-surface-variant">
            <Link href="/login" className="font-semibold text-primary underline underline-offset-2">
              Log in
            </Link>{" "}
            to create a personal token for your account. Building an automated client?{" "}
            <code className="font-mono text-on-surface">POST /api/eval/token</code> creates a fresh
            test user and returns a bearer token.
          </p>
        ) : (
          <p className="rounded-input border border-outline bg-surface-steel p-md text-body-sm text-on-surface-variant">
            Creates a real token for your account, stored only as a SHA-256 hash and valid for 30
            days. It is shown once here, so copy it before leaving the page.
          </p>
        )}

        <div>
          <button
            type="button"
            onClick={() => void handleCreateToken()}
            disabled={!hydrated || !userEmail || creating || token !== null}
            className="btn btn-primary min-h-[48px] px-xl"
          >
            {creating ? "Creating token…" : token ? "Token created" : "Create token"}
          </button>
        </div>

        {tokenError && (
          <p role="alert" className="text-body-sm text-error">
            {tokenError}
          </p>
        )}

        <div aria-live="polite">
          {token && (
            <div className="flex flex-col justify-between gap-md rounded-input border border-primary bg-primary-container p-md sm:flex-row sm:items-center">
              <div className="flex min-w-0 flex-col gap-xs">
                <span className="text-label-sm font-semibold text-primary">
                  Copy now — this token will not be shown again
                  {expiresAt ? ` · valid until ${formatExpiry(expiresAt)}` : ""}
                </span>
                <code className="break-all font-mono text-body-md text-on-surface">{token}</code>
              </div>
              <button
                type="button"
                onClick={() => handleCopy(token, "token")}
                className="btn btn-secondary min-h-[44px] shrink-0 gap-sm px-md text-label-sm"
              >
                {copied === "token" ? (
                  <Check aria-hidden="true" strokeWidth={1.5} className="h-4 w-4 text-primary" />
                ) : (
                  <Copy aria-hidden="true" strokeWidth={1.5} className="h-4 w-4" />
                )}
                {copied === "token" ? "Copied" : "Copy token"}
              </button>
            </div>
          )}
        </div>

        {copyError && (
          <p role="alert" className="text-body-sm text-error">
            {copyError}
          </p>
        )}
      </section>

      <section className="flex flex-col gap-md">
        <h2 className="font-headline text-headline-md text-on-surface">Setup steps</h2>
        <ol className="flex flex-col gap-lg border-t border-outline pt-lg">
          {SETUP_STEPS.map((step, index) => (
            <li key={step} className="flex gap-md">
              <span className="font-headline text-headline-sm tabular-nums text-primary">
                {index + 1}.
              </span>
              <p className="text-body-md text-on-surface">{step}</p>
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
}
