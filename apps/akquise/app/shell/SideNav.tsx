"use client";
import { useState } from "react";
import Icon, { type IconName } from "../Icon";
import {
  navItem,
  v1NavBottom,
  v1NavGroups,
  v1NavTop,
  type NavItem,
} from "@/lib/v1-navigation";

/**
 * Linke Navigation StudioONE V1, Variante B: Cockpit, StudioONE AI,
 * Meine Favoriten und aufklappbare Arbeitsbereiche (höchstens einer offen).
 */
export default function SideNav({
  activeId,
  openGroup,
  onToggleGroup,
  onSelect,
  onOpenAI,
  favorites,
  onFavorites,
  favoritesOpen,
  onFavoritesOpen,
  compact,
  onCompact,
  busy,
  onLogout,
}: {
  activeId: string | null;
  openGroup: string | null;
  onToggleGroup: (id: string) => void;
  onSelect: (item: NavItem) => void;
  onOpenAI: () => void;
  favorites: string[] | null;
  onFavorites: (ids: string[]) => void;
  favoritesOpen: boolean;
  onFavoritesOpen: (open: boolean) => void;
  compact: boolean;
  onCompact: (compact: boolean) => void;
  busy: boolean;
  onLogout: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [dragged, setDragged] = useState<string | null>(null);
  const favs = favorites ?? [];
  const isFav = (id: string) => favs.includes(id);
  function toggleFav(id: string) {
    onFavorites(isFav(id) ? favs.filter((f) => f !== id) : [...favs, id]);
  }
  function move(id: string, by: number) {
    const from = favs.indexOf(id);
    const to = from + by;
    if (from < 0 || to < 0 || to >= favs.length) return;
    const next = [...favs];
    next.splice(from, 1);
    next.splice(to, 0, id);
    onFavorites(next);
  }
  function dropOn(id: string) {
    if (!dragged || dragged === id) return;
    const next = favs.filter((f) => f !== dragged);
    next.splice(next.indexOf(id), 0, dragged);
    onFavorites(next);
    setDragged(null);
  }
  const link = (item: NavItem, label = item.label, favorite = false) => (
    <button
      type="button"
      className={favorite ? "v1-nav-link v1-nav-fav" : "v1-nav-link"}
      // Favoriten spiegeln nur; markiert wird der Eintrag in seiner Gruppe.
      aria-current={!favorite && activeId === item.id ? "page" : undefined}
      data-active={(favorite && activeId === item.id) || undefined}
      disabled={busy}
      title={compact ? label : undefined}
      aria-label={compact ? label : undefined}
      onClick={() => onSelect(item)}
    >
      <Icon name={item.icon as IconName} size={20} />
      <span className="v1-nav-text">
        {label}
        {!item.target && <small className="v1-nav-soon">In Vorbereitung</small>}
      </span>
    </button>
  );
  const star = (item: NavItem) => (
    <button
      type="button"
      className="v1-star"
      aria-pressed={isFav(item.id)}
      disabled={favorites === null}
      aria-label={
        isFav(item.id)
          ? `${item.label} aus den Favoriten entfernen`
          : `${item.label} zu den Favoriten hinzufügen`
      }
      title={
        isFav(item.id) ? "Aus Favoriten entfernen" : "Zu Favoriten hinzufügen"
      }
      onClick={() => toggleFav(item.id)}
    >
      <Icon name="star" size={16} />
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
        <div className="v1-nav-row">
          <button
            type="button"
            className="v1-nav-link v1-nav-ai"
            aria-haspopup="dialog"
            title={compact ? "StudioONE AI" : undefined}
            aria-label={compact ? "StudioONE AI" : undefined}
            onClick={onOpenAI}
          >
            <Icon name="spark" size={20} />
            <span className="v1-nav-text">StudioONE AI</span>
          </button>
        </div>
      </div>

      <section className="v1-favs" aria-label="Meine Favoriten">
        <div className="v1-nav-heading">
          <button
            type="button"
            className="v1-nav-section-toggle"
            aria-expanded={compact ? false : favoritesOpen}
            title={compact ? "Meine Favoriten" : undefined}
            aria-label={compact ? "Meine Favoriten" : undefined}
            onClick={() => {
              if (compact) {
                onCompact(false);
                onFavoritesOpen(true);
              } else onFavoritesOpen(!favoritesOpen);
            }}
          >
            {compact ? (
              <Icon name="star" size={20} />
            ) : (
              <span>Meine Favoriten</span>
            )}
            {!compact && <Icon name="chevron" size={14} />}
          </button>
          {!compact && favoritesOpen && favs.length > 0 && (
            <button
              type="button"
              className="v1-nav-edit"
              aria-pressed={editing}
              onClick={() => setEditing(!editing)}
            >
              {editing ? "Fertig" : "Ordnen"}
            </button>
          )}
        </div>
        {!compact && favoritesOpen && (
          <ul className="v1-fav-list">
            {favorites === null && (
              <li className="v1-nav-hint">Wird geladen …</li>
            )}
            {favorites !== null && favs.length === 0 && (
              <li className="v1-nav-hint">
                Mit dem Stern neben einem Eintrag fügst du Favoriten hinzu.
              </li>
            )}
            {favs.map((id, index) => {
              const item = navItem(id);
              if (!item) return null;
              return (
                <li
                  key={id}
                  className="v1-nav-row"
                  data-dragging={dragged === id || undefined}
                  draggable={editing}
                  onDragStart={(e) => {
                    setDragged(id);
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", id);
                  }}
                  onDragOver={(e) => {
                    if (editing && dragged) e.preventDefault();
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    dropOn(id);
                  }}
                  onDragEnd={() => setDragged(null)}
                >
                  {editing && (
                    <span className="v1-grip" aria-hidden="true">
                      <Icon name="grip" size={16} />
                    </span>
                  )}
                  {link(item, item.favoriteLabel || item.label, true)}
                  {editing ? (
                    <span className="v1-fav-order">
                      <button
                        type="button"
                        className="v1-mini"
                        disabled={index === 0}
                        aria-label={`${item.favoriteLabel || item.label} nach oben`}
                        onClick={() => move(id, -1)}
                      >
                        <Icon name="up" size={16} />
                      </button>
                      <button
                        type="button"
                        className="v1-mini"
                        disabled={index === favs.length - 1}
                        aria-label={`${item.favoriteLabel || item.label} nach unten`}
                        onClick={() => move(id, 1)}
                      >
                        <Icon name="down" size={16} />
                      </button>
                    </span>
                  ) : null}
                  {star(item)}
                </li>
              );
            })}
          </ul>
        )}
      </section>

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
                      {star(item)}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>

      <div className="v1-nav-bottom">
        {v1NavBottom.map((item) => (
          <div key={item.id} className="v1-nav-row">
            {link(item)}
          </div>
        ))}
        <div className="v1-nav-row">
          <button
            type="button"
            className="v1-nav-link"
            title={compact ? "Abmelden" : undefined}
            aria-label={compact ? "Abmelden" : undefined}
            onClick={onLogout}
          >
            <Icon name="logout" size={20} />
            <span className="v1-nav-text">Abmelden</span>
          </button>
        </div>
        <div className="v1-nav-row v1-nav-compact-toggle">
          <button
            type="button"
            className="v1-nav-link"
            aria-pressed={compact}
            title={compact ? "Navigation ausklappen" : undefined}
            aria-label={
              compact ? "Navigation ausklappen" : "Navigation verkleinern"
            }
            onClick={() => onCompact(!compact)}
          >
            <Icon name="panel" size={20} />
            <span className="v1-nav-text">Navigation verkleinern</span>
          </button>
        </div>
      </div>
    </nav>
  );
}
