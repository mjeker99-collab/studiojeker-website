import { notFound } from "next/navigation";
import { multiTenant } from "@/lib/tenancy/mode.mjs";
import { plans } from "@/lib/product/config";
import Account from "./Account";

export const dynamic = "force-dynamic";
export const metadata = { title: "Firma und Konto · StudioONE" };
export default function Page() {
  if (!multiTenant()) notFound();
  return <Account plans={plans.map(({ id, name, users, monthlyChf }) => ({ id, name, users, monthlyChf }))} />;
}
