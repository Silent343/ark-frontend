"use client";

import { useState } from "react";
import { RotateCcw } from "lucide-react";
import type { WorkspacePreferences } from "../../domain/entities/workspace-administration";
import { useWorkspacePreferences } from "../hooks/use-workspace-administration";
import { workspaceAdministration } from "../../public";
import { applyWorkspacePreferences } from "../lib/apply-workspace-preferences";
import { ErrorState, PageHeader, Skeleton } from "@/shared/presentation/components/ui";
import { useI18n } from "@/shared/i18n/presentation/i18n-provider";

export function PreferencesScreen() {
  const { data, loading, error, reload } = useWorkspacePreferences();
  if (loading) return <Skeleton className="h-56 max-w-4xl" />;
  if (error || !data) return <ErrorState message={error ?? "No se encontraron las preferencias."} onRetry={reload} />;
  return <PreferencesContent initial={data} />;
}

function PreferencesContent({ initial }: { initial: WorkspacePreferences }) {
  const { t, locale } = useI18n();
  const [preferences, setPreferences] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean } | null>(null);

  async function persist(next?: WorkspacePreferences) {
    setSaving(true);
    try {
      const saved = next
        ? await workspaceAdministration.savePreferences.execute(next)
        : await workspaceAdministration.resetPreferences.execute();
      setPreferences(saved);
      applyWorkspacePreferences(saved);
      setFeedback({ text: t("preferences.saved", "Guardado") });
    } catch {
      setFeedback({ text: "No se pudieron guardar tus preferencias. Intenta de nuevo.", error: true });
    } finally {
      setSaving(false);
    }
  }

  function update<K extends keyof WorkspacePreferences>(key: K, value: WorkspacePreferences[K]) {
    void persist({ ...preferences, [key]: value });
  }

  return (
    <div className="pm-workspace max-w-4xl">
      <PageHeader
        eyebrow={t("preferences.eyebrow", "Configuración del espacio")}
        title={t("preferences.title", "Preferencias")}
        description={locale === "en" ? "Changes are saved on this browser." : locale === "pt" ? "As alterações são salvas neste navegador." : "Los cambios se guardan en este navegador."}
        actions={
          <button type="button" className="pm-button" disabled={saving} onClick={() => void persist()}>
            <RotateCcw size={15} /> {t("preferences.reset", "Restablecer")}
          </button>
        }
      />
      {feedback && <p className={`mt-3 text-sm ${feedback.error ? "pm-alert pm-danger" : "pm-muted"}`} role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}

      <fieldset disabled={saving} className="pm-card mt-6 grid gap-5 p-5 sm:grid-cols-2 sm:p-6">
        <label className="pm-field">
          <span>{t("preferences.language", "Idioma")}</span>
          <select value={preferences.language} onChange={(event) => update("language", event.target.value)}>
            <option value="Español (Latinoamérica)">{t("language.es", "Español (Latinoamérica)")}</option>
            <option value="English">{t("language.en", "English")}</option>
            <option value="Português">{t("language.pt", "Português")}</option>
          </select>
        </label>
        <div className="pm-field">
          <span>{t("preferences.timezone", "Zona horaria")}</span>
          <p className="pm-muted">Lima, Perú (UTC−05:00)</p>
        </div>
        <label className="pm-field">
          <span>{t("preferences.renderQuality", "Calidad de renderizado 3D")}</span>
          <select value={preferences.renderQuality} onChange={(event) => update("renderQuality", event.target.value)}>
            <option>Alta (recomendada para GPU)</option>
            <option>Equilibrada</option>
            <option>Baja (ahorro de energía)</option>
          </select>
        </label>
        <div className="flex flex-col justify-center gap-3">
          <ThemeSwitch title={t("preferences.darkMode", "Tema oscuro")} checked={preferences.darkMode} onChange={() => update("darkMode", !preferences.darkMode)} />
          <ThemeSwitch title={t("preferences.compact", "Densidad compacta")} checked={preferences.compactDensity} onChange={() => update("compactDensity", !preferences.compactDensity)} />
        </div>
      </fieldset>
    </div>
  );
}

function ThemeSwitch({ title, checked, onChange }: { title: string; checked: boolean; onChange: () => void }) {
  return (
    <label className="flex items-center justify-between gap-4 text-sm">
      {title}
      <button type="button" role="switch" aria-label={title} aria-checked={checked} onClick={onChange}
        className={`relative h-6 w-11 rounded-full transition-colors ${checked ? "bg-[#3268e8]" : "bg-[#cbd3dd]"}`}>
        <span className={`absolute top-1 size-4 rounded-full bg-white transition-all ${checked ? "left-6" : "left-1"}`} />
      </button>
    </label>
  );
}
