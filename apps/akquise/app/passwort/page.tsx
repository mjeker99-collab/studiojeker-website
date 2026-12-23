import { notFound } from "next/navigation";
import { multiTenant } from "@/lib/tenancy/mode.mjs";

import Password from "./Password";

export const dynamic = "force-dynamic";
export const metadata = { title: "Passwort zurücksetzen · StudioONE" };
export default function Page() {
  if (!multiTenant()) notFound();
  return <Password />;
}
