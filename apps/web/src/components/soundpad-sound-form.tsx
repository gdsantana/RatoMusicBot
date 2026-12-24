"use client";

import { useEffect, useState } from "react";
import type { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { ApiError, fetchJson } from "@/lib/fetch-json";
import { convertToWav, uploadSound } from "@/lib/soundpad/convert.client";
import { MAX_CATEGORY_LENGTH, MAX_NAME_LENGTH, MAX_SOURCE_BYTES } from "@/lib/soundpad/limits";
import { MAX_DURATION_MS } from "@/lib/soundpad/wav";
import type { SoundpadSound } from "@/types/soundpad";

export type SoundpadTranslations = ReturnType<typeof useTranslations<"dashboard.control.soundpad">>;

type SoundpadSoundFormProps = {
  /** Existing category names, offered as suggestions. */
  categories: string[];
  /** While busy the dialog must stay open, or the outcome would be lost. */
  onBusyChange: (busy: boolean) => void;
  onCancel: () => void;
  onDone: (message: string) => void;
  /** Absent when adding a sound. */
  sound?: SoundpadSound;
  t: SoundpadTranslations;
  /** Collection endpoint of the guild's custom sounds. */
  url: string;
};

type Busy = { step: "converting" | "saving" | "removing" } | { step: "uploading"; percent: number };

export function SoundpadSoundForm({ categories, onBusyChange, onCancel, onDone, sound, t, url }: SoundpadSoundFormProps) {
  const [name, setName] = useState(sound?.name ?? "");
  const [category, setCategory] = useState(sound?.category ?? "");
  const [gain, setGain] = useState(Math.round((sound?.gain ?? 1) * 100));
  const [file, setFile] = useState<File | null>(null);
  const [confirmingRemoval, setConfirmingRemoval] = useState(false);
  const [busy, setBusy] = useState<Busy | null>(null);
  const [error, setError] = useState("");
  const isBusy = busy !== null;

  useEffect(() => {
    onBusyChange(isBusy);
    return () => onBusyChange(false);
  }, [isBusy, onBusyChange]);

  const complete = Boolean(name.trim() && category.trim() && (sound || file));

  async function run(action: () => Promise<string>) {
    if (busy) return;
    setError("");
    try {
      onDone(await action());
    } catch (reason) {
      setError(describeError(reason, t));
      setBusy(null);
    }
  }

  const submit = () => run(async () => {
    const values = { category: category.trim(), name: name.trim() };
    if (sound) {
      // Only what changed, so another admin's edit to a different field is not undone.
      const changes = {
        ...(values.category !== sound.category && { category: values.category }),
        ...(values.name !== sound.name && { name: values.name }),
        ...(gain !== Math.round(sound.gain * 100) && { gain: gain / 100 }),
      };
      if (Object.keys(changes).length === 0) return "";
      setBusy({ step: "saving" });
      await fetchJson(`${url}/${sound.id}`, { method: "PATCH", body: JSON.stringify(changes) });
      return t("form.updated", { name: values.name });
    }
    setBusy({ step: "converting" });
    const wav = await convertToWav(file!);
    setBusy({ step: "uploading", percent: 0 });
    await uploadSound(url, { ...values, wav }, (percent) => setBusy({ step: "uploading", percent }));
    return t("form.added", { name: values.name });
  });

  const remove = () => run(async () => {
    setBusy({ step: "removing" });
    await fetchJson(`${url}/${sound!.id}`, { method: "DELETE" });
    return t("form.removed", { name: sound!.name });
  });

  return (
    <form className="min-h-0 space-y-4 overflow-y-auto overscroll-contain p-0.5" onSubmit={(event) => { event.preventDefault(); if (complete) void submit(); }}>
      <h3 className="text-sm font-bold">{sound ? t("form.editTitle") : t("form.addTitle")}</h3>

      {!sound && (
        <Field>
          <FieldLabel htmlFor="soundpad-file">{t("form.file")}</FieldLabel>
          <Input id="soundpad-file" type="file" accept="audio/*" required autoFocus disabled={Boolean(busy)} aria-describedby="soundpad-file-hint" onChange={(event) => {
            const picked = event.target.files?.[0] ?? null;
            setFile(picked);
            setError("");
            // Suggest the file name, but keep a name the user typed.
            if (!name.trim() || name === suggestName(file)) setName(suggestName(picked));
          }} />
          <FieldDescription id="soundpad-file-hint" className="text-xs">{t("form.fileHint", { seconds: MAX_DURATION_MS / 1000, size: MAX_SOURCE_BYTES / 1024 / 1024 })}</FieldDescription>
        </Field>
      )}
      <Field>
        <FieldLabel htmlFor="soundpad-name">{t("form.name")}</FieldLabel>
        <Input id="soundpad-name" required autoFocus={Boolean(sound)} maxLength={MAX_NAME_LENGTH} disabled={Boolean(busy)} value={name} onChange={(event) => setName(event.target.value)} />
      </Field>
      <Field>
        <FieldLabel htmlFor="soundpad-category">{t("form.category")}</FieldLabel>
        <Input id="soundpad-category" list="soundpad-categories" required maxLength={MAX_CATEGORY_LENGTH} disabled={Boolean(busy)} value={category} onChange={(event) => setCategory(event.target.value)} />
        <datalist id="soundpad-categories">{categories.map((label) => <option key={label} value={label} />)}</datalist>
      </Field>
      {sound && (
        <Field>
          <FieldLabel htmlFor="soundpad-gain">{t("form.gain", { value: gain })}</FieldLabel>
          <input id="soundpad-gain" type="range" min="0" max="100" className="mixer-range w-full text-secondary" style={{ background: `linear-gradient(to right, var(--secondary) ${gain}%, #35313a ${gain}%)` }} disabled={Boolean(busy)} value={gain} onChange={(event) => setGain(Number(event.target.value))} />
        </Field>
      )}

      {busy && (
        <div className="space-y-2">
          <p role="status" className="text-xs text-muted-foreground">{t(`form.${busy.step}`)}</p>
          {busy.step === "uploading" && <Progress value={busy.percent} aria-label={t("form.uploading")} />}
        </div>
      )}
      {error && <FieldError className="text-xs">{error}</FieldError>}

      {confirmingRemoval ? (
        // The key forces a new mount, so autoFocus reaches the safe button.
        <div key="confirm" role="group" aria-label={t("form.confirmRemoval", { name: sound!.name })} className="flex flex-wrap items-center justify-end gap-2 border border-red-300/50 p-3">
          <p className="min-w-0 flex-1 text-xs [overflow-wrap:anywhere]">{t("form.confirmRemoval", { name: sound!.name })}</p>
          <Button type="button" variant="outline" autoFocus disabled={Boolean(busy)} onClick={() => setConfirmingRemoval(false)}>{t("form.keep")}</Button>
          <Button type="button" variant="destructive" className="text-red-300 dark:text-red-300" disabled={Boolean(busy)} onClick={() => void remove()}>{t("form.remove")}</Button>
        </div>
      ) : (
        <div className="flex flex-wrap justify-end gap-2">
          {sound && <Button type="button" variant="destructive" className="mr-auto text-red-300 dark:text-red-300" disabled={Boolean(busy)} onClick={() => setConfirmingRemoval(true)}>{t("form.remove")}</Button>}
          <Button type="button" variant="outline" disabled={Boolean(busy)} onClick={onCancel}>{t("form.cancel")}</Button>
          <Button type="submit" disabled={!complete || Boolean(busy)}>{sound ? t("form.save") : t("form.add")}</Button>
        </div>
      )}
    </form>
  );
}

function suggestName(file: File | null): string {
  return file?.name.replace(/\.[^.]+$/, "").slice(0, MAX_NAME_LENGTH) ?? "";
}

export function describeError(error: unknown, t: SoundpadTranslations): string {
  const key = `errors.${error instanceof ApiError ? error.code : ""}`;
  return t.has(key as never) ? t(key as never) : t("errors.UNKNOWN");
}
