"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { changePlanAction, saveStorePromptAction } from "@/app/admin/actions";
import { StoreForm } from "@/app/admin/studio";
import { Accordion, FooterEditor } from "@/components/admin/studio-extra";
import { inputClass, SaveNote, useSaveNote } from "@/components/commerce/save-note";
import { STORE_PROMPT_PLACEHOLDER } from "@/lib/industries";
import type { StorefrontPayload } from "@/lib/types";

export function PlanSettings({ data, role }: { data: StorefrontPayload; role: string }) {
  const router = useRouter();
  const plan = data.settings.plan === "growth" || data.settings.plan === "custom" ? data.settings.plan : "link";
  const [confirmLink, setConfirmLink] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function apply(next: "link" | "growth") {
    setPending(true);
    setError("");
    const result = await changePlanAction(data.storeId, next);
    setPending(false);
    if ("error" in result && result.error) {
      setError(result.error);
      return;
    }
    setConfirmLink(false);
    router.refresh();
  }

  function choose(value: string) {
    if (value === "custom") {
      window.location.href = "mailto:customsnairobi@gmail.com?subject=Custom%20Brand&body=i%20would%20like%20to%20have%20my%20own%20custom%20brand.";
      return;
    }
    if (value === plan) return;
    if (value === "link" && plan === "growth") {
      setConfirmLink(true);
      return;
    }
    if (value === "link" || value === "growth") void apply(value);
  }

  return (
    <Accordion title="Plan settings">
      {role === "owner" ? (
        <label className="block text-sm">
          Plan
          <select className="mt-1 h-11 w-full rounded-lg border border-line bg-transparent px-3" value={plan} onChange={(event) => choose(event.target.value)}>
            <option value="link">Link</option>
            <option value="growth">Growth</option>
            <option value="custom">Custom Brand</option>
          </select>
        </label>
      ) : (
        <p className="text-sm">Only the shop owner can change the plan. This shop is on {plan === "custom" ? "Custom Brand" : plan === "growth" ? "Growth" : "Link"}.</p>
      )}
      {confirmLink ? (
        <div className="mt-3 space-y-3 rounded-xl border border-line p-3 text-sm">
          <p>Switching to Link keeps the 30 most recently published products visible and hides the rest. M-Pesa, card payments, member prices, and newsletters stop being offered. Saved payment details stay on the shop. Departments you already have stay, and new ones stop at 5.</p>
          <div className="flex justify-end gap-2">
            <button type="button" className="h-11 rounded-full border border-line px-4" onClick={() => setConfirmLink(false)}>No</button>
            <button type="button" disabled={pending} className="h-11 rounded-full bg-ink px-4 text-canvas disabled:opacity-40" onClick={() => void apply("link")}>{pending ? "Saving…" : "Yes, switch to Link"}</button>
          </div>
        </div>
      ) : null}
      {error ? <p className="mt-2 text-sm text-sale">{error}</p> : null}
    </Accordion>
  );
}

export function StorePromptForm({ data }: { data: StorefrontPayload }) {
  const router = useRouter();
  const [storePrompt, setStorePrompt] = useState(data.settings.storePrompt);
  const save = useSaveNote();
  return (
    <form
      className="space-y-3"
      onSubmit={async (event) => {
        event.preventDefault();
        const result = await saveStorePromptAction(data.storeId, storePrompt);
        save.report(result);
        if ("ok" in result) router.refresh();
      }}
    >
      <p className="text-sm text-muted">Describe the shop and its products. This adds context for generated descriptions. Leave out prices, sizes, and data-format instructions.</p>
      <textarea className={inputClass(save.invalid("storePrompt"))} rows={6} value={storePrompt} onChange={(event) => { setStorePrompt(event.target.value); save.edit("storePrompt"); }} placeholder={STORE_PROMPT_PLACEHOLDER} />
      <button className="rounded-full bg-ink px-5 py-2 text-sm text-canvas" type="submit">Save store prompt</button>
      <SaveNote note={save.note} />
    </form>
  );
}

export function ShopSettingsPanels({ data }: { data: StorefrontPayload }) {
  return (
    <div className="space-y-4">
      <StoreForm data={data} allowPassword={false} credentials={false} />
      <Accordion title="Business rules">
        <FooterEditor data={data} embedded />
      </Accordion>
    </div>
  );
}
