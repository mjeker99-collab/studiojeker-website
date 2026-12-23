import { redirect } from "next/navigation";
import { multiTenant } from "@/lib/tenancy/mode.mjs";
import { page, PageHead } from "../parts";
import SignupFlow from "./Signup";

export const metadata = page(
  "Registrierung",
  "Abo wählen und StudioONE einrichten: der geführte Einstieg im Test.",
  "/produkt/registrierung",
);
export default async function Registrierung({
  searchParams,
}: {
  searchParams: Promise<{ abo?: string | string[] }>;
}) {
  const { abo } = await searchParams;
  if (multiTenant()) redirect("/registrieren");
  return (
    <>
      <PageHead
        title="StudioONE einrichten"
        text="Du testest den Ablauf. Es entsteht kein Konto, und deine Angaben bleiben in diesem Browser-Tab. Verwende bitte Beispieldaten."
      />
      <section className="ps-section ps-tight">
        <div className="ps-wrap ps-narrow">
          <SignupFlow initialPlan={typeof abo === "string" ? abo : undefined} />
        </div>
      </section>
    </>
  );
}
