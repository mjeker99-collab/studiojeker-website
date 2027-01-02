/** Small line icons, drawn for StudioONE. Decorative: the label beside them carries the meaning. */
const paths = {
  home: "M4 11 12 4l8 7v9h-5v-6H9v6H4z",
  people: "M9 11a3.2 3.2 0 1 0 0-6.4A3.2 3.2 0 0 0 9 11zM3 20c0-3.6 2.6-6 6-6s6 2.4 6 6M16 5a3 3 0 0 1 0 5.8M18 14.6c1.9.9 3 2.9 3 5.4",
  layers: "m12 4 8.5 4.5L12 13 3.5 8.5zM4 12.5l8 4.2 8-4.2M4 16.5l8 4.2 8-4.2",
  folder: "M3.5 6.5h6l2 2.5h9v10.5h-17z",
  picture: "M4 5h16v14H4zM4 16l5-5 4 4 2.5-2.5L20 17M15.5 9.5h.01",
  calendar: "M4 6h16v14H4zM4 10.5h16M8 3.5V7M16 3.5V7",
  settings: "M4 7h9M17 7h3M4 17h3M11 17h9M15 9.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4zM9 19.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4z",
  logout: "M10 4H5v16h5M9.5 12H20M16.5 8.5 20 12l-3.5 3.5",
  menu: "M4 7h16M4 12h16M4 17h16",
  close: "m6 6 12 12M18 6 6 18",
  mail: "M3.5 6h17v12.5h-17zM4 7l8 6 8-6",
  pen: "m4 20 1.2-4.5L16.5 4.2l3.3 3.3L8.5 18.8zM14.5 6.2l3.3 3.3",
  megaphone: "M4 10v4l3 .5L17 19V5L7 9.5zM7.5 14.5 9 20h2.5l-1-4.4M20 10v4",
  file: "M6 3.5h8l4 4v13H6zM14 3.5v4h4M9 12h6M9 15.5h6",
  drive: "M9 4h6l6 10.5-3 5.5H6l-3-5.5zM9 4l6 10.5h6M15 4 6 20M3 14.5h12",
  text: "M5 7V5h14v2M12 5v14M9 19h6",
  video: "M8 5.5v13l10.5-6.5z",
  graphic: "M4 4h16v16H4zM4 9.5h16M10 9.5V20",
  check: "m5 12.5 4.5 4.5L19 7",
  chevron: "m9 5 7 7-7 7",
  back: "m15 5-7 7 7 7",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3A4 4 0 0 0 13 5.3l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1-1",
  person: "M12 12a3.8 3.8 0 1 0 0-7.6 3.8 3.8 0 0 0 0 7.6zM5 20.5c0-4 3-6.5 7-6.5s7 2.5 7 6.5",
  desktop: "M3.5 5h17v11h-17zM9 20h6M12 16v4",
  phone: "M7.5 3.5h9v17h-9zM11 17.5h2",
  undo: "M8 5 4 9l4 4M4 9h10a5.5 5.5 0 0 1 0 11h-4",
  redo: "m16 5 4 4-4 4M20 9H10a5.5 5.5 0 0 0 0 11h4",
  receipt: "M6 3.5h12v17l-3-2-3 2-3-2-3 2zM9 8.5h6M9 12.5h6",
  download: "M12 4v11M7.5 11 12 15.5l4.5-4.5M4.5 20h15",
} as const;
export type IconName = keyof typeof paths;
export default function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={paths[name]} />
    </svg>
  );
}
