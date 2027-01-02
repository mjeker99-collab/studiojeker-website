"use client";
import { useCallback, useEffect, useState } from "react";
import "./finance.css";
import { call, type State } from "./shared";
import Overview from "./Overview";
import Offers from "./Offers";
import Orders from "./Orders";
import Invoices from "./Invoices";
import OpenItems from "./OpenItems";
import Master from "./Master";

const views: Record<string, typeof Offers> = {
  Finanzübersicht: Overview, Offerten: Offers, Aufträge: Orders, Rechnungen: Invoices, "Offene Posten": OpenItems, Stammdaten: Master,
};
export default function Finance({ section, target, onOpen }: { section: string; target?: string; onOpen: (section: string, id?: string) => void }) {
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState("");
  const reload = useCallback(async () => {
    setState(await call<State>("state"));
  }, []);
  useEffect(() => {
    let active = true;
    call<State>("state").then(
      (value) => active && setState(value),
      (e: Error) => active && setError(e.message),
    );
    return () => { active = false; };
  }, []);
  if (error) return <p role="alert" className="error">{error}</p>;
  if (!state) return <p role="status">Daten werden geladen …</p>;
  const View = views[section];
  return (
    <div className="finance">
      {!state.settings.companyName && section !== "Stammdaten" && (
        <p className="finance-hint is-box">
          Bevor du Belege versendest, braucht es Firmenadresse, MWST-Nummer und Bankverbindung.{" "}
          <button type="button" className="secondary" onClick={() => onOpen("Stammdaten")}>Stammdaten ergänzen</button>
        </p>
      )}
      <View key={`${section}:${target ?? ""}`} state={state} target={target} reload={reload} onOpen={onOpen} />
    </div>
  );
}
