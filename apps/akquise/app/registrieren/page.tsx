import { notFound } from "next/navigation";
import { multiTenant } from "@/lib/tenancy/mode.mjs";
import { plans } from "@/lib/product/config";
import Register from "./Register";

export const dynamic = "force-dynamic";
export const metadata = { title: "Registrieren · StudioONE" };
export default function Page() {
  if (!multiTenant()) notFound();
  return <Register plans={plans.map(({ id, name, users }) => ({ id, name, users }))} />;
}
