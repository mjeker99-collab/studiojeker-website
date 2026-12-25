import { notFound } from "next/navigation";
import { multiTenant } from "@/lib/tenancy/mode.mjs";

import Confirm from "./Confirm";

export const dynamic = "force-dynamic";
export const metadata = { title: "E-Mail-Adresse bestätigen · StudioONE" };
export default function Page() {
  if (!multiTenant()) notFound();
  return <Confirm />;
}
