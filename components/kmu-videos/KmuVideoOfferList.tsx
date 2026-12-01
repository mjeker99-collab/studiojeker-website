"use client";

import { formatKmuPrice } from "@/studio/schemaTypes/kmuVideosDefaults";
import type { KmuVideosDocument } from "@/lib/content/kmu-videos";
import { useKmuVideoContent } from "./useKmuVideoContent";
import styles from "./KmuVideos.module.css";

export function KmuVideoOfferList({ initial }: { initial: KmuVideosDocument | null }) {
  const { offers, priceNote } = useKmuVideoContent(initial);
  return (
    <>
      <dl className={styles.offerList}>
        {offers.map(({ _key, name, price, summary }) => (
          <div key={_key}>
            <dt><strong>{name} · {formatKmuPrice(price)}</strong></dt>
            <dd>{summary}</dd>
          </div>
        ))}
      </dl>
      <p>Alle Preise {priceNote.replace(/\.$/, "")}.</p>
    </>
  );
}
