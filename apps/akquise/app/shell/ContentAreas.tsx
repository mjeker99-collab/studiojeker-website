"use client";

export type ContentArea =
  "text" | "image" | "video" | "motion" | "audio" | "graphic";

/** Drawn previews so each area is recognisable at a glance (no stock photos needed). */
function Art({ area }: { area: ContentArea }) {
  const common = {
    viewBox: "0 0 240 150",
    role: "img" as const,
    preserveAspectRatio: "xMidYMid slice",
  };
  switch (area) {
    case "text":
      return (
        <svg {...common} aria-label="Textdokument mit Überschrift und Absätzen">
          <rect width="240" height="150" fill="#eaf8fb" />
          <rect x="52" y="18" width="136" height="132" rx="10" fill="#fff" />
          <rect x="68" y="36" width="82" height="10" rx="5" fill="#11171b" />
          {[58, 70, 82, 98, 110, 122].map((y, i) => (
            <rect
              key={y}
              x="68"
              y={y}
              width={i % 3 === 2 ? 64 : 104}
              height="6"
              rx="3"
              fill="#b9c8cf"
            />
          ))}
          <rect x="150" y="30" width="28" height="28" rx="8" fill="#00c5e8" />
          <path
            d="M158 44l4 4 8-9"
            stroke="#0f1519"
            strokeWidth="2.5"
            fill="none"
            strokeLinecap="round"
          />
        </svg>
      );
    case "image":
      return (
        <svg {...common} aria-label="Foto mit Bergen und Sonne">
          <defs>
            <linearGradient id="ca-sky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#0b3b4a" />
              <stop offset="1" stopColor="#00afcc" />
            </linearGradient>
          </defs>
          <rect width="240" height="150" fill="url(#ca-sky)" />
          <circle cx="176" cy="44" r="16" fill="#ffd27a" />
          <path
            d="M0 150l62-70 38 40 30-30 60 60z"
            fill="#0f1519"
            opacity=".85"
          />
          <path d="M90 150l60-64 90 64z" fill="#13303a" />
          <rect
            x="16"
            y="14"
            width="56"
            height="20"
            rx="10"
            fill="#fff"
            opacity=".9"
          />
          <text
            x="44"
            y="28"
            textAnchor="middle"
            fontSize="10"
            fontWeight="600"
            fill="#11171b"
          >
            KI-Bild
          </text>
        </svg>
      );
    case "video":
      return (
        <svg {...common} aria-label="Videobild mit Abspielknopf und Zeitleiste">
          <rect width="240" height="150" fill="#1d2a33" />
          <rect x="16" y="16" width="208" height="96" rx="10" fill="#2e4350" />
          <circle cx="120" cy="64" r="22" fill="#fff" opacity=".92" />
          <path d="M114 52v24l20-12z" fill="#0f1519" />
          <rect x="16" y="124" width="208" height="8" rx="4" fill="#41545f" />
          <rect x="16" y="124" width="84" height="8" rx="4" fill="#00c5e8" />
        </svg>
      );
    case "motion":
      return (
        <svg
          {...common}
          aria-label="Dreidimensionaler Würfel mit Bewegungsbahn"
        >
          <rect width="240" height="150" fill="#f1f0fb" />
          <path d="M120 28l44 24v48l-44 24-44-24V52z" fill="#7267d9" />
          <path d="M120 28l44 24-44 24-44-24z" fill="#9b93ea" />
          <path d="M120 76v48l44-24V52z" fill="#574cc0" />
          <path
            d="M40 120c30-40 130-40 160-90"
            stroke="#00c5e8"
            strokeWidth="3"
            strokeDasharray="6 6"
            fill="none"
          />
        </svg>
      );
    case "audio":
      return (
        <svg {...common} aria-label="Tonspur als Wellenform">
          <rect width="240" height="150" fill="#fdf3e3" />
          {Array.from({ length: 24 }, (_, i) => {
            const h = [20, 44, 66, 38, 80, 52, 30, 70][i % 8];
            return (
              <rect
                key={i}
                x={24 + i * 8}
                y={75 - h / 2}
                width="5"
                height={h}
                rx="2.5"
                fill={i < 10 ? "#e5a32b" : "#d9c3a0"}
              />
            );
          })}
        </svg>
      );
    case "graphic":
      return (
        <svg {...common} aria-label="Grafiklayout mit Farbflächen und Titel">
          <rect width="240" height="150" fill="#e8f6ef" />
          <rect x="30" y="18" width="84" height="114" rx="10" fill="#35ac78" />
          <rect x="124" y="18" width="86" height="54" rx="10" fill="#11171b" />
          <rect x="124" y="80" width="86" height="52" rx="10" fill="#fff" />
          <rect x="42" y="100" width="52" height="8" rx="4" fill="#fff" />
          <rect x="42" y="114" width="36" height="6" rx="3" fill="#c8eedc" />
          <circle cx="167" cy="45" r="14" fill="#00c5e8" />
        </svg>
      );
  }
}

const areas: {
  id: ContentArea;
  label: string;
  hint: string;
  available: boolean;
  note?: string;
}[] = [
  {
    id: "text",
    label: "Text",
    hint: "Beiträge, Werbetexte, Website-Texte",
    available: true,
  },
  {
    id: "image",
    label: "Foto & Bild",
    hint: "KI-Bilder, Bildbearbeitung",
    available: true,
  },
  {
    id: "video",
    label: "Video",
    hint: "Videoplan und Storyboard",
    available: true,
    note: "KI-Video folgt",
  },
  {
    id: "motion",
    label: "Animation & 3D",
    hint: "Logo-, Produkt- und Architekturanimation",
    available: false,
    note: "Noch nicht verfügbar",
  },
  {
    id: "audio",
    label: "Audio & Musik",
    hint: "Voice-over, Musik, Podcast",
    available: false,
    note: "Noch nicht verfügbar",
  },
  {
    id: "graphic",
    label: "Grafik & Design",
    hint: "Social-Media-Grafiken im Firmendesign",
    available: true,
  },
];

export default function ContentAreas({
  active,
  onChoose,
}: {
  active?: ContentArea;
  onChoose: (area: ContentArea) => void;
}) {
  // Once an area is chosen the cards shrink, so the work itself stays in view.
  return (
    <section
      className="v1-areas"
      data-compact={active ? true : undefined}
      aria-labelledby="v1-areas-title"
    >
      <h2 id="v1-areas-title" className="sr-only">
        Was möchtest du erstellen?
      </h2>
      <div className="v1-area-grid">
        {areas.map((a) => (
          <button
            key={a.id}
            type="button"
            className="v1-area"
            aria-pressed={active === a.id}
            aria-disabled={!a.available || undefined}
            onClick={() => a.available && onChoose(a.id)}
          >
            <span className="v1-area-art">
              <Art area={a.id} />
            </span>
            <span className="v1-area-text">
              <strong>{a.label}</strong>
              <small>{a.hint}</small>
              {a.note && (
                <span
                  className={
                    a.available
                      ? "v1-status v1-status-draft"
                      : "v1-status v1-status-plan"
                  }
                >
                  {a.note}
                </span>
              )}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
