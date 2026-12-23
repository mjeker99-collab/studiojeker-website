"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { chf, getPlan, plans } from "@/lib/product/config";
import {
  channelOptions,
  emptySignup,
  fieldError,
  signupSteps,
  type Signup,
} from "@/lib/product/signup";
import { useTabDraft } from "../useTabDraft";

export default function SignupFlow({ initialPlan }: { initialPlan?: string }) {
  const router = useRouter();
  const [draft, update, reset] = useTabDraft<Signup>(
    "studioone-signup",
    emptySignup,
  );
  const [checked, setChecked] = useState(false);
  // Die Auswahl auf der Preisseite gilt, bis hier ein anderes Abo gewählt wird.
  const [linked, setLinked] = useState(initialPlan);
  const plan = getPlan(linked || draft.plan);
  const index = Math.min(draft.step, signupSteps.length - 1);
  const step = signupSteps[index];
  const last = index === signupSteps.length - 1;
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  useEffect(() => {
    if (moved.current) heading.current?.focus();
    moved.current = false;
  }, [index]);
  const go = (next: number) => {
    moved.current = true;
    setChecked(false);
    setLinked(undefined);
    update({ step: next, plan: plan.id });
  };
  const summary = signupSteps
    .flatMap((s) => s.fields)
    .map((f) => [f.label.replace(" (freiwillig)", ""), draft.values[f.name]])
    .filter(([, value]) => value);

  return (
    <form
      className="ps-tool"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const invalid = step.fields.find((f) =>
          fieldError(f, draft.values[f.name]),
        );
        if (invalid) {
          setChecked(true);
          event.currentTarget
            .querySelector<HTMLElement>(`[name="${invalid.name}"]`)
            ?.focus();
          return;
        }
        if (!last) return go(index + 1);
        update({ done: true, plan: plan.id });
        router.push("/produkt/kundenbereich");
      }}
    >
      <div className="ps-meter">
        <label htmlFor="schritt">
          Schritt {index + 1} von {signupSteps.length}
        </label>
        <progress id="schritt" max={signupSteps.length} value={index + 1} />
      </div>
      <div className="ps-tool-body">
        <h2 ref={heading} tabIndex={-1}>
          {step.title}
        </h2>
        <p>{step.text}</p>
        {index === 0 && (
          <fieldset className="ps-choices">
            <legend className="ps-hidden">Abo wählen</legend>
            {plans.map((item) => (
              <label key={item.id}>
                <input
                  type="radio"
                  name="abo"
                  checked={plan.id === item.id}
                  onChange={() => {
                    setLinked(undefined);
                    update({ plan: item.id });
                  }}
                />
                <span>
                  <strong>
                    {item.name}, {chf(item.monthlyChf)} pro Monat
                  </strong>
                  {item.audience} {item.users} Benutzer, einmalige Einrichtung{" "}
                  {chf(item.setupChf)}.
                </span>
              </label>
            ))}
          </fieldset>
        )}
        {index === 2 && (
          <dl className="ps-summary">
            <div>
              <dt>Abo {plan.name}, erster Monat</dt>
              <dd>{chf(plan.monthlyChf)}</dd>
            </div>
            <div>
              <dt>Einmalige Einrichtung</dt>
              <dd>{chf(plan.setupChf)}</dd>
            </div>
            <div>
              <dt>Total exkl. MWST</dt>
              <dd>
                <strong>{chf(plan.monthlyChf + plan.setupChf)}</strong>
              </dd>
            </div>
          </dl>
        )}
        {step.fields.map((field) => {
          const value = draft.values[field.name] ?? "";
          const error = checked ? fieldError(field, value) : "";
          const set = (text: string) =>
            update({ values: { ...draft.values, [field.name]: text } });
          const common = {
            name: field.name,
            maxLength: 300,
            "aria-invalid": !!error,
            "aria-describedby": error ? `${field.name}-fehler` : undefined,
          };
          return (
            <div key={field.name}>
              <label className="ps-field">
                <span>{field.label}</span>
                {field.options ? (
                  <select
                    name={field.name}
                    value={value || field.options[0]}
                    onChange={(e) => set(e.target.value)}
                  >
                    {field.options.map((option) => (
                      <option key={option}>{option}</option>
                    ))}
                  </select>
                ) : field.type === "textarea" ? (
                  <textarea
                    {...common}
                    rows={3}
                    placeholder={`z. B. ${field.example}`}
                    value={value}
                    onChange={(e) => set(e.target.value)}
                  />
                ) : (
                  <input
                    {...common}
                    type={field.type ?? "text"}
                    autoComplete="off"
                    placeholder={`z. B. ${field.example}`}
                    value={value}
                    onChange={(e) => set(e.target.value)}
                  />
                )}
              </label>
              {error && (
                <p
                  className="ps-error"
                  id={`${field.name}-fehler`}
                  role="alert"
                >
                  {error}
                </p>
              )}
            </div>
          );
        })}
        {index === 7 && (
          <fieldset className="ps-choices ps-choices-row">
            <legend className="ps-hidden">Kanäle wählen</legend>
            {channelOptions.map((channel) => (
              <label key={channel}>
                <input
                  type="checkbox"
                  checked={draft.channels.includes(channel)}
                  onChange={(e) =>
                    update({
                      channels: e.target.checked
                        ? [...draft.channels, channel]
                        : draft.channels.filter((c) => c !== channel),
                    })
                  }
                />
                <span>
                  <strong>{channel}</strong>
                </span>
              </label>
            ))}
          </fieldset>
        )}
        {last && (
          <dl className="ps-summary">
            <div>
              <dt>Abo</dt>
              <dd>{plan.name}</dd>
            </div>
            {summary.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
            {!!draft.channels.length && (
              <div>
                <dt>Kanäle</dt>
                <dd>{draft.channels.join(", ")}</dd>
              </div>
            )}
          </dl>
        )}
        <div className="ps-actions">
          <button type="submit" className="ps-button">
            {step.next}
          </button>
          {index > 0 && (
            <button
              type="button"
              className="ps-button ps-secondary"
              onClick={() => go(index - 1)}
            >
              Zurück
            </button>
          )}
          {index > 0 && (
            <button
              type="button"
              className="ps-textlink"
              onClick={() => {
                moved.current = true;
                setChecked(false);
                setLinked(undefined);
                reset();
              }}
            >
              Zurücksetzen
            </button>
          )}
        </div>
      </div>
    </form>
  );
}
