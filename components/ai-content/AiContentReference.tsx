import { ProjectMediaCard } from "@/components/work/ProjectMediaCard";
import cardStyles from "@/components/work/ProjectMediaCard.module.css";
import styles from "./AiContent.module.css";
import { resolveSanityMedia, type SanityMediaField } from "@/lib/sanity/media";
import { getAiContentReferenceFallback } from "@/lib/content/ai-content";

type Props = { id: string; title: string; media?: SanityMediaField };

/** CMS media takes precedence over the three built-in examples; new entries can still be placeholders. */
export function AiContentReference({ id, title, media: field }: Props) {
  const { media, videoId } = resolveSanityMedia(field, getAiContentReferenceFallback(id, title));

  if (!media.src) {
    return (
      <div className={cardStyles.card}>
        <div className={`${cardStyles.mediaFrame} ${styles.referencePlaceholder}`} />
        <p className={cardStyles.label}>{title}</p>
      </div>
    );
  }

  return (
    <ProjectMediaCard
      locale="de"
      portrait
      item={{
        id,
        title,
        media: videoId
          ? { type: "video", provider: "vimeo", src: videoId, poster: media.src, alt: media.alt }
          : { type: "image", ...media },
      }}
    />
  );
}
