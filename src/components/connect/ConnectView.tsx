"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";

function generatePreviewToken(): string {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  const hex = Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
  return `tg_preview_${hex}`;
}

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

export function ConnectView({ serverUrl }: { serverUrl: string }) {
  const [token, setToken] = useState<string | null>(null);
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

  function handleCreateToken() {
    if (token) return;
    setToken(generatePreviewToken());
    setCopyError(null);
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
          Preview build: this is the planned MCP endpoint. The live server, token checks, and
          MCP tools ship with the backend milestone.
        </p>
      </section>

      <section className="flex flex-col gap-md border-b border-outline pb-xl">
        <div>
          <h2 className="font-headline text-headline-md text-on-surface">Personal access token</h2>
          <p className="mt-xs text-body-sm text-on-surface-variant">
            Shown once after creation. Store it in your assistant settings.
          </p>
        </div>

        <p className="rounded-input border border-outline bg-surface-steel p-md text-body-sm text-on-surface-variant">
          Preview build: token creation is simulated in this browser. The token is not saved to
          your profile, disappears when you reload, and is not accepted by any live server yet.
        </p>

        <div>
          <button
            type="button"
            onClick={handleCreateToken}
            disabled={token !== null}
            className="btn btn-primary min-h-[48px] px-xl"
          >
            {token ? "Token created" : "Create token"}
          </button>
        </div>

        <div aria-live="polite">
          {token && (
            <div className="flex flex-col justify-between gap-md rounded-input border border-primary bg-primary-container p-md sm:flex-row sm:items-center">
              <div className="flex min-w-0 flex-col gap-xs">
                <span className="text-label-sm font-semibold text-primary">
                  Copy now — this token will not be shown again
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
