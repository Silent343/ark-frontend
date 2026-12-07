import { useId, useRef } from "react";
import { Ellipsis, Star, Trash2 } from "lucide-react";
import { useI18n } from "@/shared/i18n/presentation/i18n-provider";

export function PortfolioProjectActions({
  name, favorite, canDelete, busy, onFavorite, onDelete,
}: {
  name: string;
  favorite: boolean;
  canDelete: boolean;
  busy: boolean;
  onFavorite: () => void;
  onDelete: () => void;
}) {
  const { t } = useI18n();
  const id = useId();
  const popover = useRef<HTMLDivElement>(null);
  const act = (action: () => void) => {
    popover.current?.hidePopover();
    action();
  };
  return (
    <>
      <button
        type="button"
        className="pm-icon-button pm-project-more"
        aria-label={`${t("pm.projectActions")}: ${name}`}
        popoverTarget={id}
        disabled={busy}
        onClick={(event) => {
          const panel = popover.current;
          if (!panel) return;
          const rect = event.currentTarget.getBoundingClientRect();
          panel.style.right = Math.max(8, document.documentElement.clientWidth - rect.right) + "px";
          if (window.innerHeight - rect.bottom >= 116) {
            panel.style.top = rect.bottom + 6 + "px";
            panel.style.bottom = "auto";
          } else {
            panel.style.top = "auto";
            panel.style.bottom = window.innerHeight - rect.top + 6 + "px";
          }
        }}
      >
        <Ellipsis size={19} aria-hidden="true" />
      </button>
      <div ref={popover} id={id} popover="auto" className="pm-project-menu">
        <button type="button" onClick={() => act(onFavorite)}>
          <Star size={16} aria-hidden="true" fill={favorite ? "currentColor" : "none"} />
          {t(favorite ? "pm.removeFavorite" : "pm.addFavorite")}
        </button>
        {canDelete && (
          <button type="button" className="pm-project-remove" onClick={() => act(onDelete)}>
            <Trash2 size={16} aria-hidden="true" />
            {t("pm.deleteProject")}
          </button>
        )}
      </div>
    </>
  );
}
