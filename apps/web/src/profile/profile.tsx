"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Card } from "../components";
import { profileClient, type ProfileView } from "./client";
import { profileCopy as text } from "./copy";
import styles from "./profile.module.css";

// Tela de perfil (M2-20, RF-CON-09): ver e editar nome e cidade, e ver o CPF mascarado (M2-24).

const MAX_LENGTH = 80;

/** Mesma arrumação da API: sem espaços sobrando; vazio vira `null`. */
const clean = (value: string) => value.trim().replace(/\s+/g, " ") || null;

export function Profile() {
  const client = useMemo(() => profileClient(), []);
  const [profile, setProfile] = useState<ProfileView | null>(null);
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  const show = useCallback((value: ProfileView) => {
    setProfile(value);
    setName(value.name ?? "");
    setCity(value.city ?? "");
  }, []);

  const load = useCallback(async () => {
    const result = await client.get();
    if (!result.ok) return setError(result.message);
    setError("");
    show(result.value);
  }, [client, show]);

  useEffect(() => {
    void load();
  }, [load]);

  async function reload() {
    setBusy(true);
    await load();
    setBusy(false);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!profile) return;
    setError("");
    setStatus("");
    const next = { name: clean(name), city: clean(city) };
    const changes = {
      ...(next.name === profile.name ? {} : { name: next.name }),
      ...(next.city === profile.city ? {} : { city: next.city }),
    };
    // Nada mudou: não precisa falar com a API.
    if (Object.keys(changes).length === 0) {
      show(profile);
      return setStatus(text.saved);
    }
    setBusy(true);
    const result = await client.update({ version: profile.version, ...changes });
    setBusy(false);
    if (!result.ok) return setError(result.message);
    show(result.value);
    setStatus(text.saved);
  }

  return (
    <>
      {client.mock && <p className="muted">{text.mockNotice}</p>}
      {error && (
        <div className={styles.problem}>
          <p className={styles.error} role="alert">
            {error}
          </p>
          <button
            type="button"
            className={styles.button}
            disabled={busy}
            onClick={() => void reload()}
          >
            {profile ? text.reload : text.retry}
          </button>
        </div>
      )}
      {profile === null ? (
        !error && <p className="muted">{text.loading}</p>
      ) : (
        <Card title={text.heading} variant="full">
          <form className={styles.form} onSubmit={(event) => void submit(event)}>
            <p className="muted">{text.intro}</p>
            <label htmlFor="profile-name">{text.name}</label>
            <input
              id="profile-name"
              value={name}
              maxLength={MAX_LENGTH}
              autoComplete="name"
              aria-describedby="profile-hint"
              onChange={(event) => setName(event.target.value)}
            />
            <label htmlFor="profile-city">{text.city}</label>
            <input
              id="profile-city"
              value={city}
              maxLength={MAX_LENGTH}
              autoComplete="address-level2"
              aria-describedby="profile-hint"
              onChange={(event) => setCity(event.target.value)}
            />
            <small id="profile-hint" className="muted">
              {text.hint}
            </small>
            <button type="submit" className={styles.primary} disabled={busy}>
              {busy ? text.saving : text.save}
            </button>
          </form>
        </Card>
      )}
      {profile && (
        <Card title={text.cpfHeading} variant="full">
          <p>{profile.maskedCpf ?? text.cpfMissing}</p>
          {profile.maskedCpf && <p className="muted">{text.cpfHint}</p>}
        </Card>
      )}
      <p role="status">{status}</p>
      <Link className="auth-link" href="/mais">
        {text.back}
      </Link>
    </>
  );
}
