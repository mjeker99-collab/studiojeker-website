import { features, type FeatureKey } from "@/lib/product/config";
import { DemoCall, FeatureList, page, PageHead, StatusNote } from "../parts";

export const metadata = page(
  "Funktionen",
  "Kundenakquise, Newsletter, Social Media, Website und Medien: was StudioONE heute kann und was vorbereitet wird.",
  "/produkt/funktionen",
);
const groups: [string, FeatureKey[]][] = [
  ["Kunden gewinnen", ["acquisition", "newsletter", "campaigns"]],
  ["Inhalte erstellen", ["studio", "texts", "images", "video"]],
  ["Veröffentlichen und planen", ["social", "website", "calendar"]],
  ["Zusammenarbeiten", ["library", "approvals", "brands", "support"]],
];
export default function Funktionen() {
  const ready = Object.values(features).filter((f) => f.status !== "planned");
  return (
    <>
      <PageHead
        title="Was StudioONE für dich erledigt"
        text={`${ready.length} von ${Object.keys(features).length} Funktionen sind umgesetzt. Bei jeder steht, wie weit sie ist.`}
      />
      {groups.map(([title, keys]) => (
        <section className="ps-section ps-tight" key={title}>
          <div className="ps-wrap">
            <h2>{title}</h2>
            <FeatureList keys={keys} />
          </div>
        </section>
      ))}
      <div className="ps-wrap ps-after">
        <StatusNote />
      </div>
      <DemoCall />
    </>
  );
}
