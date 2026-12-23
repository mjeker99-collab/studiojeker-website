import { notFound } from "next/navigation";
import { multiTenant } from "@/lib/tenancy/mode.mjs";

import Invitation from "./Invitation";

export const dynamic = "force-dynamic";
export const metadata = { title: "Einladung · StudioONE" };
export default function Page() {
  if (!multiTenant()) notFound();
  return <Invitation />;
}
