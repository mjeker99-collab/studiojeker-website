import { notFound } from "next/navigation";
import { multiTenant } from "@/lib/tenancy/mode.mjs";
import Unsubscribe from "./Unsubscribe";

export const dynamic = "force-dynamic";
export const metadata = { title: "Abmelden", robots: { index: false } };
export default function Page() {
  if (!multiTenant()) notFound();
  return <Unsubscribe />;
}
