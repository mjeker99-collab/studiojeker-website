"use client";
import { useEffect, useRef, useState } from "react";
import Icon, { type IconName } from "../Icon";
import { v1NavGroups, v1NavTop, type NavItem } from "@/lib/v1-navigation";

/**
 * Linke Navigation StudioONE V1, Variante D+: Cockpit, acht aufklappbare
 * Arbeitsbereiche (höchstens einer offen), unten Einstellungen und
 * Benutzerprofil mit Menü für Hilfe und Abmelden.
 */
export default function SideNav({
  activeId,
  openGroup,
  onToggleGroup,
  onSelect,
  onOpenSection,
  compact,
  onCompact,
  busy,
  onLogout,
  userName,
}: {
  activeId: string | null;
  openGroup: string | null;
  onToggleGroup: (id: string) => void;
  onSelect: (item: NavItem) => void;
  onOpenSection: (section: string) => void;
  compact: boolean;
  onCompact: (compact: boolean) => void;
  busy: boolean;
  onLogout: () => void;
  userName: string;
}) {
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const close = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenu(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setMenu(false);
      menuRef.current
        ?.querySelector<HTMLElement>("[aria-haspopup=menu]")
        ?.focus();
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", escape);
    // Tastatur: erster Menüpunkt erhält den Fokus.
    menuRef.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", escape);
    };
  }, [menu]);

  const link = (item: NavItem) => (
    <button
      type="button"
      className="v1-nav-link"
      aria-current={activeId === item.id ? "page" : undefined}
      disabled={busy}
      title={compact ? item.label : undefined}
      aria-label={compact ? item.label : undefined}
      onClick={() => onSelect(item)}
    >
      <Icon name={item.icon as IconName} size={20} />
      <span className="v1-nav-text">
        {item.label}
        {!item.target && <small className="v1-nav-soon">In Vorbereitung</small>}
      </span>
    </button>
  );

  return (
    <nav
      aria-label="Hauptnavigation"
      className="v1-sidenav"
      data-compact={compact || undefined}
    >
      <div className="v1-nav-top">
        {v1NavTop.map((item) => (
          <div key={item.id} className="v1-nav-row">
            {link(item)}
          </div>
        ))}
      </div>

      <div className="v1-nav-groups">
        {v1NavGroups.map((group) => {
          const open = !compact && openGroup === group.id;
          const containsActive = group.items.some((i) => i.id === activeId);
          return (
            <div
              key={group.id}
              className="v1-nav-group"
              data-open={open || undefined}
              data-has-active={containsActive || undefined}
            >
              <button
                type="button"
                className="v1-nav-group-toggle"
                aria-expanded={open}
                aria-controls={`v1-nav-${group.id}`}
                title={compact ? group.label : undefined}
                aria-label={compact ? group.label : undefined}
                onClick={() => {
                  if (compact) {
                    onCompact(false);
                    if (openGroup !== group.id) onToggleGroup(group.id);
                  } else onToggleGroup(group.id);
                }}
              >
                <Icon name={group.icon as IconName} size={20} />
                <span className="v1-nav-text">{group.label}</span>
                {!compact && <Icon name="chevron" size={14} />}
              </button>
              {open && (
                <ul id={`v1-nav-${group.id}`} className="v1-nav-sub">
                  {group.items.map((item) => (
                    <li key={item.id} className="v1-nav-row">
                      {link(item)}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>

      <div className="v1-nav-bottom">
        <div className="v1-nav-row">
          <button
            type="button"
            className="v1-nav-link"
            aria-current={activeId === "einstellungen" ? "page" : undefined}
            disabled={busy}
            title={compact ? "Einstellungen" : undefined}
            aria-label={compact ? "Einstellungen" : undefined}
            onClick={() => onOpenSection("Einstellungen")}
          >
            <Icon name="settings" size={20} />
            <span className="v1-nav-text">Einstellungen</span>
          </button>
        </div>
        <div className="v1-nav-row v1-user" ref={menuRef}>
          <button
            type="button"
            className="v1-nav-link"
            aria-haspopup="menu"
            aria-expanded={menu}
            aria-current={activeId === "profil" ? "page" : undefined}
            title={compact ? `Benutzerprofil · ${userName}` : undefined}
            aria-label={compact ? "Benutzerprofil" : undefined}
            onClick={() => setMenu(!menu)}
          >
            <span className="v1-avatar" aria-hidden="true">
              {userName
                .split(/\s+/)
                .map((p) => p[0])
                .join("")
                .slice(0, 2)
                .toUpperCase()}
            </span>
            <span className="v1-nav-text">
              Benutzerprofil
              <small className="v1-nav-user">{userName}</small>
            </span>
          </button>
          {!compact && (
            <button
              type="button"
              className="v1-nav-collapse"
              aria-label="Navigation verkleinern"
              title="Navigation verkleinern"
              onClick={() => onCompact(true)}
            >
              <Icon name="panel" size={18} />
            </button>
          )}
          {menu && (
            <div className="v1-user-menu" role="menu" aria-label="Benutzermenü">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenu(false);
                  onOpenSection("Profil");
                }}
              >
                <Icon name="person" size={18} /> Mein Profil
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenu(false);
                  onOpenSection("Hilfe");
                }}
              >
                <Icon name="help" size={18} /> Hilfe
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenu(false);
                  onLogout();
                }}
              >
                <Icon name="logout" size={18} /> Abmelden
              </button>
            </div>
          )}
        </div>
        {compact && (
          <div className="v1-nav-row">
            <button
              type="button"
              className="v1-nav-link"
              aria-label="Navigation ausklappen"
              title="Navigation ausklappen"
              onClick={() => onCompact(false)}
            >
              <Icon name="panel" size={20} />
            </button>
          </div>
        )}
      </div>
    </nav>
  );
}
