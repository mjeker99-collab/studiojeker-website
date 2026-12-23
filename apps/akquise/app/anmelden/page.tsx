import { notFound } from "next/navigation";
import { multiTenant } from "@/lib/tenancy/mode.mjs";

import Login from "./Login";

export const dynamic = "force-dynamic";
export const metadata = { title: "Anmelden · StudioONE" };
export default function Page() {
  if (!multiTenant()) notFound();
  return <Login />;
}
