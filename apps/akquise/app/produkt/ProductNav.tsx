"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

const links = [
  ["Funktionen", "/produkt/funktionen"],
  ["Demo", "/produkt/demo"],
  ["Preise", "/produkt/preise"],
  ["Hilfe", "/produkt/hilfe"],
  ["Kontakt", "/produkt/kontakt"],
] as const;

export default function ProductNav() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      toggle.current?.focus();
    };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [open]);
  const link = (label: string, href: string, className?: string) => (
    <Link
      key={href}
      href={href}
      className={className}
      aria-current={path === href ? "page" : undefined}
      onClick={() => setOpen(false)}
    >
      {label}
    </Link>
  );
  return (
    <>
      <button
        ref={toggle}
        type="button"
        className="ps-menu-button"
        aria-expanded={open}
        aria-controls="ps-nav"
        onClick={() => setOpen(!open)}
      >
        {open ? "Schliessen" : "Menü"}
      </button>
      <nav
        id="ps-nav"
        className="ps-nav"
        data-open={open}
        aria-label="Hauptnavigation"
      >
        {links.map(([label, href]) => link(label, href))}
        {link("Login", "/produkt/login", "ps-nav-login")}
      </nav>
    </>
  );
}
