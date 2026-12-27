"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import type { Locale } from "@/types/i18n";
import { studiojekerContact } from "@/lib/content/contact";
import {
  CONTACT_FIELD_LIMITS,
  CONTACT_FIELD_MINIMUMS,
  validateContactPayload,
} from "@/lib/security/contact";
import { Button } from "@/components/ui/Button";
import { TurnstileWidget } from "./TurnstileWidget";
import styles from "./ContactPage.module.css";

/** Same-origin PHP endpoint shipped in the static export for Metanet/Plesk. */
const DEFAULT_CONTACT_ENDPOINT = "/api/contact.php";

const captchaMessage: Record<Locale, string> = {
  de: "Die Sicherheitsprüfung ist noch nicht abgeschlossen. Bitte warten Sie kurz und senden Sie die Nachricht erneut.",
  en: "The security check is not complete yet. Please wait a moment and send your message again.",
};

type ContactFormLabels = {
  id: string;
  name: string;
  company: string;
  email: string;
  phone: string;
  message: string;
  submit: string;
  privacyNote: string;
  privacyLinkLabel: string;
  success: string;
  error: string;
  sending: string;
};

type ContactFormProps = {
  labels: ContactFormLabels;
  privacyHref: string;
  locale: Locale;
  returnPath?: string;
  inquiryTopic?: string;
};

function resolveContactEndpoint(): string {
  const override = process.env.NEXT_PUBLIC_CONTACT_FORM_ENDPOINT?.trim();
  return override || DEFAULT_CONTACT_ENDPOINT;
}

/**
 * Contact form UI — same markup/classes as the approved contact layout.
 * Static Metanet hosting: POST JSON to /api/contact.php (PHP on Apache).
 * Optional NEXT_PUBLIC_CONTACT_FORM_ENDPOINT overrides the path for tests.
 */
export function ContactForm({
  labels, privacyHref, locale, returnPath = locale === "en" ? "/en/contact/" : "/contact/", inquiryTopic,
}: ContactFormProps) {
  const [status, setStatus] = useState<
    "idle" | "sending" | "success" | "error" | "captcha"
  >("idle");
  // Every token is valid for one submission only.
  const [captchaRound, setCaptchaRound] = useState(0);
  const endpoint = resolveContactEndpoint();
  const topicPrefix = inquiryTopic?.trim() ? `Paket: ${inquiryTopic.trim().slice(0, 200)}\n\n` : "";

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === "sending") return;

    const form = event.currentTarget;
    const data = new FormData(form);

    const message = data.get("message");
    const validated = validateContactPayload({
      name: data.get("name"),
      company: data.get("company"),
      email: data.get("email"),
      phone: data.get("phone"),
      message,
      website: data.get("website"),
      turnstileToken: data.get("cf-turnstile-response") || undefined,
      locale,
    });

    if (!validated.ok) {
      if (validated.code === "honeypot") {
        // Some autofill tools populate the decoy. Keep the enquiry for a retry.
        const decoy = form.elements.namedItem("website");
        if (decoy instanceof HTMLInputElement) decoy.value = "";
      }
      setStatus("error");
      return;
    }

    if (!validated.data.turnstileToken) {
      setStatus("captcha");
      return;
    }

    setStatus("sending");

    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: validated.data.name,
          company: validated.data.company ?? "",
          email: validated.data.email,
          phone: validated.data.phone ?? "",
          message: `${topicPrefix}${validated.data.message}`,
          locale,
          website: "",
          turnstileToken: validated.data.turnstileToken,
          source: "studiojeker-website",
        }),
      });

      const result = await response.json();
      if (!response.ok || result?.ok !== true) {
        setStatus(result?.error === "captcha" ? "captcha" : "error");
        return;
      }

      form.reset();
      setStatus("success");
    } catch {
      setStatus("error");
    } finally {
      setCaptchaRound((round) => round + 1);
    }
  }

  return (
    <form
      id={labels.id}
      className={styles.form}
      method="post"
      action={endpoint}
      onSubmit={onSubmit}
      noValidate={false}
    >
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="returnPath" value={returnPath} />
      {/* Honeypot — must remain empty. Hidden from assistive tech. */}
      <label className={styles.honeypot} aria-hidden="true" inert>
        <span>Website</span>
        <input
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          defaultValue=""
        />
      </label>

      <label className={styles.field}>
        <span className="visually-hidden">{labels.name}</span>
        <input
          name="name"
          type="text"
          required
          autoComplete="name"
          placeholder={labels.name}
          minLength={CONTACT_FIELD_MINIMUMS.name}
          maxLength={CONTACT_FIELD_LIMITS.name}
        />
      </label>
      <label className={styles.field}>
        <span className="visually-hidden">{labels.company}</span>
        <input
          name="company"
          type="text"
          autoComplete="organization"
          placeholder={labels.company}
          minLength={CONTACT_FIELD_MINIMUMS.company}
          maxLength={CONTACT_FIELD_LIMITS.company}
        />
      </label>
      <label className={styles.field}>
        <span className="visually-hidden">{labels.email}</span>
        <input
          name="email"
          type="email"
          required
          autoComplete="email"
          placeholder={labels.email}
          minLength={CONTACT_FIELD_MINIMUMS.email}
          maxLength={CONTACT_FIELD_LIMITS.email}
        />
      </label>
      <label className={styles.field}>
        <span className="visually-hidden">{labels.phone}</span>
        <input
          name="phone"
          type="tel"
          autoComplete="tel"
          placeholder={labels.phone}
          minLength={CONTACT_FIELD_MINIMUMS.phone}
          maxLength={CONTACT_FIELD_LIMITS.phone}
        />
      </label>
      <label className={styles.field}>
        <span className="visually-hidden">{labels.message}</span>
        <textarea
          name="message"
          required
          rows={5}
          placeholder={labels.message}
          minLength={CONTACT_FIELD_MINIMUMS.message}
          maxLength={CONTACT_FIELD_LIMITS.message - topicPrefix.length}
        />
      </label>
      <p className={styles.privacy}>
        {labels.privacyNote}{" "}
        <Link href={privacyHref}>{labels.privacyLinkLabel}</Link>.
      </p>
      <TurnstileWidget locale={locale} round={captchaRound} />
      <Button type="submit" variant="primary" showArrow disabled={status === "sending"}>
        {status === "sending" ? labels.sending : labels.submit}
      </Button>
      {status === "idle" && (
        <p id="contact-received" className={styles.nativeSuccess} tabIndex={-1}>
          {labels.success}
        </p>
      )}
      {status !== "idle" && status !== "sending" ? (
        <p className={styles.formStatus} role="status" aria-live="polite">
          {status === "success" ? labels.success : (
            <>
              {status === "error" ? labels.error : captchaMessage[locale]}{" "}
              {locale === "en" ? "You can also email us at" : "Sie erreichen uns auch unter"}{" "}
              <a href={`mailto:${studiojekerContact.email}`}>{studiojekerContact.email}</a>.
            </>
          )}
        </p>
      ) : null}
    </form>
  );
}
