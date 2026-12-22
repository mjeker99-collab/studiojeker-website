import { ProjectMediaCard } from "@/components/work/ProjectMediaCard";
import cardStyles from "@/components/work/ProjectMediaCard.module.css";
import { resolveSanityMedia, type SanityMediaField } from "@/lib/sanity/media";

type Props = { id: string; title: string; media?: SanityMediaField };

/** Work sample tile. Shows a neutral frame until a usable medium is set in Sanity. */
export function AiContentReference({ id, title, media: field }: Props) {
  const { media, videoId } = resolveSanityMedia(field, { src: "", alt: title, width: 1200, height: 800 });

  if (!media.src) {
    return (
      <div className={cardStyles.card}>
        <div className={cardStyles.mediaFrame} />
        <p className={cardStyles.label}>{title}</p>
      </div>
    );
  }

  return (
    <ProjectMediaCard
      locale="de"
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
