"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { KeyboardIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Kbd } from "@/components/ui/kbd";
import { areSingleKeysOn, setSingleKeysOn, SOUNDS_PER_PAGE, usePlayerShortcuts } from "@/lib/shortcuts";

/** Each entry lists the keys that do the same. "space" is translated. */
const groups = [
  { id: "player", shortcuts: [["toggle", ["space", "K"]], ["skip", ["N"]], ["volumeUp", ["+"]], ["volumeDown", ["−"]], ["mute", ["M"]]] },
  { id: "mixer", shortcuts: [["channel", ["1 – 4"]], ["toggleChannel", ["P"]]] },
  { id: "soundpad", shortcuts: [["toggle", ["S"]], ["play", [`Ctrl + 1 – ${SOUNDS_PER_PAGE}`]], ["previousPage", ["Ctrl + ,"]], ["nextPage", ["Ctrl + ."]]] },
] as const;

export function ShortcutsDialog() {
  const t = useTranslations("dashboard.control.shortcuts");
  const [open, setOpen] = useState(false);
  const [singleKeys, setSingleKeys] = useState(true);
  const changeOpen = (next: boolean) => { setSingleKeys(areSingleKeysOn()); setOpen(next); };

  usePlayerShortcuts(({ type }) => {
    if (type !== "help") return false;
    changeOpen(true);
    return true;
  });

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon-sm" className="hidden md:inline-flex pointer-coarse:hidden" aria-label={t("title")} aria-keyshortcuts="?" title={`${t("title")} (?)`}>
          <KeyboardIcon aria-hidden="true" />
        </Button>
      </DialogTrigger>
      {/* aria-modal also turns the shortcuts off while the list is open. */}
      <DialogContent aria-modal="true" closeLabel={t("close")} className="flex max-h-[calc(100dvh-2rem)] max-w-md flex-col gap-4 overflow-y-auto border font-mono">
        <div className="pr-10">
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription className="text-xs">{t("description")}</DialogDescription>
        </div>
        {groups.map((group) => (
          <section key={group.id} aria-labelledby={`shortcuts-${group.id}`}>
            <h3 id={`shortcuts-${group.id}`} className="text-xs font-bold text-secondary">{t(`${group.id}.title`)}</h3>
            <dl className="mt-1">
              {group.shortcuts.map(([name, keys]) => (
                <div key={name} className="flex items-center justify-between gap-4 border-b py-2 text-xs">
                  <dt>{t(`${group.id}.${name}` as never)}</dt>
                  <dd className="flex shrink-0 gap-1.5">{keys.map((key) => <Kbd key={key}>{key === "space" ? t("space") : key}</Kbd>)}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
        <label className="flex cursor-pointer items-center gap-2.5 text-xs">
          <input type="checkbox" className="size-4 shrink-0 accent-secondary" checked={singleKeys} onChange={(event) => { setSingleKeysOn(event.target.checked); setSingleKeys(areSingleKeysOn()); }} />
          {t("singleKeys")}
        </label>
      </DialogContent>
    </Dialog>
  );
}
