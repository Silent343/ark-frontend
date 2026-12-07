import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/shared/i18n/presentation/i18n-provider";
import { RestError } from "@/shared/infrastructure/rest-client";

export function DeleteProjectDialog({ name, close, confirm, reload }: {
  name: string;
  close: () => void;
  confirm: (confirmation: string) => Promise<void>;
  reload: () => void;
}) {
  const { t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [stale, setStale] = useState(false);
  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    input.current?.focus();
    return () => node?.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="pm-delete-title"
      aria-describedby="pm-delete-description"
      className="pm-dialog pm-delete-project"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="pm-dialog-heading"><h2 id="pm-delete-title">{t("pm.deleteProject")}</h2></div>
      <form className="pm-form" onSubmit={async (event) => {
        event.preventDefault();
        if (busy || stale || value !== name) return;
        setBusy(true);
        setError("");
        try {
          await confirm(value);
        } catch (reason) {
          const needsReload = reason instanceof RestError && [403, 404, 409, 428].includes(reason.status);
          setStale(needsReload);
          setError(t(needsReload ? "pm.deleteProjectStale" : "pm.deleteProjectFailed"));
          setBusy(false);
        }
      }}>
        <p id="pm-delete-description">{t("pm.deleteProjectWarning")}</p>
        <label className="pm-field">
          <span>{t("pm.typeProjectName")}</span>
          <strong className="pm-delete-project-name">{name}</strong>
          <input
            ref={input}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            disabled={busy || stale}
            maxLength={200}
          />
        </label>
        {error && <p role="alert" className="pm-alert pm-danger">{error}</p>}
        <div className="pm-dialog-actions">
          <button className="pm-button" type="button" disabled={busy} onClick={close}>{t("pm.cancel")}</button>
          {stale ? (
            <button className="pm-button pm-primary" type="button" onClick={reload}>{t("pm.reloadProjects")}</button>
          ) : (
            <button className="pm-button pm-button-danger" type="submit" disabled={busy || value !== name}>
              {t(busy ? "pm.deletingProject" : "pm.deleteProject")}
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}
