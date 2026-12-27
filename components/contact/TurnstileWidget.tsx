"use client";

import { useEffect, useRef } from "react";
import type { Locale } from "@/types/i18n";
import styles from "./ContactPage.module.css";

type Turnstile = {
  render: (container: HTMLElement, options: Record<string, string>) => string | undefined;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
};

const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim();

let scriptPromise: Promise<Turnstile> | undefined;

function loadTurnstile(): Promise<Turnstile> {
  scriptPromise ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_SRC;
    script.async = true;
    script.onload = () => {
      const api = (window as unknown as { turnstile?: Turnstile }).turnstile;
      if (api) resolve(api);
      else reject(new Error("Turnstile unavailable"));
    };
    script.onerror = () => {
      script.remove();
      scriptPromise = undefined;
      reject(new Error("Turnstile failed to load"));
    };
    document.head.append(script);
  });
  return scriptPromise;
}

/**
 * Cloudflare Turnstile. Adds a hidden `cf-turnstile-response` field to the
 * surrounding form. Cloudflare is contacted only once the form comes near the
 * viewport. Increase `round` to request a fresh token.
 */
export function TurnstileWidget({ locale, round }: { locale: Locale; round: number }) {
  const container = useRef<HTMLDivElement>(null);
  const widget = useRef<{ api: Turnstile; id: string } | null>(null);

  useEffect(() => {
    const node = container.current;
    if (!node || !siteKey) return;
    let active = true;

    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      observer.disconnect();
      loadTurnstile().then((api) => {
        if (!active) return;
        const id = api.render(node, {
          sitekey: siteKey,
          language: locale,
          theme: "light",
          size: "flexible",
        });
        if (id) widget.current = { api, id };
      }).catch(() => {
        // Blocked or offline: submitting shows the message with the email address.
      });
    }, { rootMargin: "300px" });
    observer.observe(node);

    return () => {
      active = false;
      observer.disconnect();
      widget.current?.api.remove(widget.current.id);
      widget.current = null;
    };
  }, [locale]);

  useEffect(() => {
    if (round > 0) widget.current?.api.reset(widget.current.id);
  }, [round]);

  return siteKey ? <div ref={container} className={styles.captcha} /> : null;
}
