"use client";

import Image from "next/image";
import { useMemo, useState, type FormEvent } from "react";
import {
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  LoaderCircle,
  LockKeyhole,
  Mail,
  UserRound,
} from "lucide-react";
import { useI18n } from "@/shared/i18n/presentation/i18n-provider";

export type AuthMode = "login" | "register";
export type AuthPayload = Record<string, string | boolean>;

interface AuthScreenProps {
  mode: AuthMode;
  setupRequired: boolean;
  busy: boolean;
  error: string;
  onModeChange: (mode: AuthMode) => void;
  onAuthenticate: (mode: AuthMode, payload: AuthPayload) => Promise<void>;
}

/** Focused IAM entry point: one primary task, progressive disclosure and no password persistence. */
export function AuthScreen({
  mode,
  setupRequired,
  busy,
  error,
  onModeChange,
  onAuthenticate,
}: AuthScreenProps) {
  const { t } = useI18n();
  const [showPassword, setShowPassword] = useState(false);
  const [password, setPassword] = useState("");
  const [clientError, setClientError] = useState("");
  const registering = mode === "register";

  const passwordChecks = useMemo(
    () => [
      { label: t("c.passwordLength"), valid: password.length >= 12 },
      { label: t("c.passwordLetter"), valid: /[A-Za-z]/.test(password) },
      { label: t("c.passwordNumber"), valid: /\d/.test(password) },
    ],
    [password, t],
  );

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") || "");
    const secret = String(form.get("password") || "");
    setClientError("");

    if (registering && secret !== String(form.get("confirm_password") || "")) {
      setClientError(t("c.passwordMismatch"));
      return;
    }

    const payload: AuthPayload = registering
      ? {
          name: String(form.get("name") || ""),
          email,
          password: secret,
          terms_accepted: form.get("legal_consent") === "on",
          privacy_accepted: form.get("legal_consent") === "on",
        }
      : {
          email,
          password: secret,
          remember_me: form.get("remember_me") === "on",
        };
    await onAuthenticate(mode, payload);
  };

  const changeMode = (next: AuthMode) => {
    setPassword("");
    setShowPassword(false);
    setClientError("");
    onModeChange(next);
  };

  return (
    <main className="auth-shell">
      <section className="auth-access">
        <div className="auth-brand">
          <Image src="/ark-logo.svg" alt="" width={56} height={56} priority unoptimized />
          <strong>Ark</strong>
        </div>

        <div className="auth-form-frame">
          <div className="auth-form-heading">
            <h1>{t(registering ? "c.createAccount" : "c.signIn")}</h1>
            <p>{t(setupRequired ? "c.firstAccount" : registering ? "c.registerHelp" : "c.accountHelp")}</p>
          </div>


          <form className="auth-form" onSubmit={submit} aria-busy={busy}>
            {registering && (
              <label className="auth-field" htmlFor="auth-name">
                <span>{t("pm.field.name")}</span>
                <span className="auth-input-control">
                  <UserRound aria-hidden="true" />
                  <input id="auth-name" name="name" required maxLength={100} autoComplete="name" placeholder={t("c.namePlaceholder")} />
                </span>
              </label>
            )}

            <label className="auth-field" htmlFor="auth-email">
              <span>{t("c.email")}</span>
              <span className="auth-input-control">
                <Mail aria-hidden="true" />
                <input id="auth-email" name="email" type="email" required maxLength={254} autoComplete="email" inputMode="email" placeholder="nombre@estudio.com" />
              </span>
            </label>

            <label className="auth-field" htmlFor="auth-password">
              <span>{t("c.password")}</span>
              <span className="auth-input-control auth-password-control">
                <KeyRound aria-hidden="true" />
                <input
                  id="auth-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={registering ? 12 : 1}
                  maxLength={128}
                  autoComplete={registering ? "new-password" : "current-password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  aria-describedby={registering ? "password-requirements" : undefined}
                />
                <button type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={t(showPassword ? "c.hidePassword" : "c.showPassword")}>
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </span>
            </label>

            {registering && (
              <>
                <label className="auth-field" htmlFor="auth-password-confirmation">
                  <span>{t("c.confirmPassword")}</span>
                  <span className="auth-input-control">
                    <LockKeyhole aria-hidden="true" />
                    <input id="auth-password-confirmation" name="confirm_password" type={showPassword ? "text" : "password"} required minLength={12} maxLength={128} autoComplete="new-password" />
                  </span>
                </label>
                <div id="password-requirements" className="auth-password-rules">
                  {passwordChecks.map((check) => (
                    <span key={check.label} data-valid={check.valid}><Check size={12} aria-hidden="true" /> {check.label}</span>
                  ))}
                </div>
                <label className="auth-check">
                  <input name="legal_consent" type="checkbox" required />
                  <span>{t("c.acceptLegalPrefix")} <a href="/legal/terms.html" target="_blank" rel="noreferrer">{t("c.terms")}</a> {t("c.and")} <a href="/legal/privacy.html" target="_blank" rel="noreferrer">{t("c.privacy")}</a>.</span>
                </label>
              </>
            )}

            {!registering && (
              <label className="auth-check"><input name="remember_me" type="checkbox" /><span>{t("c.rememberMe")}</span></label>
            )}

            {(clientError || error) && <p className="auth-error" role="alert">{clientError || error}</p>}

            <button disabled={busy} className="auth-submit">
              <span>{t(registering ? "c.createAccount" : "c.signIn")}</span>
              {busy ? <LoaderCircle className="animate-spin" size={17} /> : <ArrowRight size={17} />}
            </button>
          </form>

          {!setupRequired && (
            <p className="auth-mode-switch">
              <button type="button" disabled={busy} onClick={() => changeMode(registering ? "login" : "register")}>
                {t(registering ? "c.signIn" : "c.createAccount")}
              </button>
            </p>
          )}
        </div>
      </section>

    </main>
  );
}
