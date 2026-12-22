import assert from "node:assert/strict";
import test from "node:test";
import {
  buildFallbackSocialCaption,
  buildSocialCaptionPromptRules,
  cleanGeneratedCaption,
  finalizeCaptionForPublish,
  INSTAGRAM_LINK_IN_BIO,
  mergeSocialCaptionsWithoutOverwrite,
  SOCIAL_PLATFORMS,
  socialCaptionsHaveEdited,
  socialCaptionsSchema,
  validateSocialCaption,
} from "./social-captions";

test("platform config holds Instagram and Facebook rules in one place", () => {
  assert.equal(SOCIAL_PLATFORMS.instagram.targetChars, 400);
  assert.equal(SOCIAL_PLATFORMS.instagram.maxChars, 2200);
  assert.equal(SOCIAL_PLATFORMS.instagram.maxHashtags, 5);
  assert.equal(SOCIAL_PLATFORMS.instagram.maxMentions, 20);
  assert.equal(SOCIAL_PLATFORMS.instagram.requiredEnding, "🔗link in bio");

  assert.equal(SOCIAL_PLATFORMS.facebook.targetChars, 500);
  assert.equal(SOCIAL_PLATFORMS.facebook.maxChars, 63206);
  assert.equal(SOCIAL_PLATFORMS.facebook.maxHashtags, 3);
  assert.equal(SOCIAL_PLATFORMS.facebook.appendShopUrl, true);
});

test("Instagram rejects URLs, excess hashtags/mentions, over-max length, and missing link in bio on publish", () => {
  const withUrl = validateSocialCaption("instagram", `Check this out https://evil.example/sale\n\n${INSTAGRAM_LINK_IN_BIO}`, {
    forPublish: true,
  });
  assert.equal(withUrl.valid, false);
  assert.ok(withUrl.errors.some((e) => e.toLowerCase().includes("url") || e.toLowerCase().includes("link")));

  const tooManyTags = validateSocialCaption("instagram", "#a #b #c #d #e #f\n\n🔗link in bio", { forPublish: true });
  assert.equal(tooManyTags.valid, false);
  assert.equal(tooManyTags.hashtags, 6);

  const tooManyMentions = validateSocialCaption(
    "instagram",
    `${Array.from({ length: 21 }, (_, i) => `@u${i}`).join(" ")}\n\n${INSTAGRAM_LINK_IN_BIO}`,
    { forPublish: true },
  );
  assert.equal(tooManyMentions.valid, false);
  assert.equal(tooManyMentions.mentions, 21);

  const tooLong = validateSocialCaption("instagram", `${"a".repeat(2201)}`, { forPublish: false });
  assert.equal(tooLong.valid, false);

  const missingEnding = validateSocialCaption("instagram", "Soft linen shirt ready for the weekend.", { forPublish: true });
  assert.equal(missingEnding.valid, false);
  assert.ok(missingEnding.errors.some((e) => e.includes(INSTAGRAM_LINK_IN_BIO)));

  const ok = validateSocialCaption("instagram", `Soft linen shirt ready for the weekend. #linen #style\n\n${INSTAGRAM_LINK_IN_BIO}`, {
    forPublish: true,
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.overTarget, false);
});

test("cleanGeneratedCaption strips URLs, trims hashtags/mentions, and enforces Instagram ending", () => {
  const raw = `Come see it at https://invented.example/item #one #two #three #four #five #six ${Array.from({ length: 22 }, (_, i) => `@m${i}`).join(" ")}`;
  const cleaned = cleanGeneratedCaption("instagram", raw);
  assert.ok(!cleaned.includes("https://invented.example/item"));
  assert.ok(cleaned.endsWith(INSTAGRAM_LINK_IN_BIO));
  const check = validateSocialCaption("instagram", cleaned, { forPublish: true });
  assert.equal(check.valid, true);
  assert.equal(check.hashtags, 5);
  assert.equal(check.mentions, 20);
});

test("Facebook enforces max 3 hashtags, rejects foreign URLs, and inserts real shop URL via code", () => {
  const shopUrl = "https://shop.example/acme/p/prod-1";
  const tooManyTags = validateSocialCaption("facebook", "Fresh drop #a #b #c #d", { shopUrl, forPublish: true });
  assert.equal(tooManyTags.valid, false);
  assert.equal(tooManyTags.hashtags, 4);

  const foreignUrl = finalizeCaptionForPublish("facebook", "Fresh drop at https://invented.example/fake", shopUrl);
  assert.equal(foreignUrl.ok, false);

  const finalized = finalizeCaptionForPublish("facebook", "Fresh drop for sunny days. Tap to view or order. #style", shopUrl);
  assert.equal(finalized.ok, true);
  if (finalized.ok) {
    assert.ok(finalized.caption.endsWith(shopUrl));
    assert.ok(finalized.caption.includes("Fresh drop for sunny days."));
  }

  const cleanedFb = cleanGeneratedCaption("facebook", "Love this https://ai-invented.example/x #one #two #three #four");
  assert.ok(!cleanedFb.includes("https://ai-invented.example/x"));
  assert.equal(validateSocialCaption("facebook", cleanedFb).valid, true);
});

test("empty or zero price is omitted from fallback captions and prompt rules", () => {
  const zeroCaption = buildFallbackSocialCaption("instagram", {
    listingKind: "service",
    name: "Express Gel Manicure",
    subtitle: "Clean shaping and glossy finish",
    priceMajor: 0,
    currency: "KES",
  });
  assert.ok(!zeroCaption.includes("KES"));
  assert.ok(!zeroCaption.includes("0"));
  assert.ok(zeroCaption.includes("view or book"));
  assert.ok(zeroCaption.endsWith(INSTAGRAM_LINK_IN_BIO));

  const nullPriceProduct = buildFallbackSocialCaption("facebook", {
    listingKind: "product",
    name: "Canvas Tote",
    description: "Sturdy daily carryall.",
    priceMajor: null,
    currency: "GBP",
  });
  assert.ok(!nullPriceProduct.includes("£"));
  assert.ok(nullPriceProduct.includes("view or order"));

  const promptNoPrice = buildSocialCaptionPromptRules("service", ["instagram", "facebook"], { priceMajor: 0, currency: "KES" });
  assert.ok(promptNoPrice.includes("do NOT mention any price"));
  assert.ok(promptNoPrice.includes("view or book"));
  assert.ok(promptNoPrice.includes("🔗link in bio"));
});

test("mergeSocialCaptionsWithoutOverwrite protects edited captions unless overwriteEdited is true", () => {
  const current = {
    instagram: { text: "My custom IG caption\n\n🔗link in bio", edited: true },
    facebook: { text: "Old generated FB caption", edited: false },
  };
  assert.equal(socialCaptionsHaveEdited(current, ["instagram"]), true);
  assert.equal(socialCaptionsHaveEdited(current, ["facebook"]), false);

  const kept = mergeSocialCaptionsWithoutOverwrite(current, {
    instagram: "New AI IG caption",
    facebook: "New AI FB caption",
  });
  assert.equal(kept.instagram?.text, "My custom IG caption\n\n🔗link in bio");
  assert.equal(kept.instagram?.edited, true);
  assert.equal(kept.facebook?.text, "New AI FB caption");
  assert.equal(kept.facebook?.edited, false);

  const overwritten = mergeSocialCaptionsWithoutOverwrite(
    current,
    { instagram: "New AI IG caption", facebook: "New AI FB caption" },
    { overwriteEdited: true },
  );
  assert.equal(overwritten.instagram?.text, `New AI IG caption\n\n${INSTAGRAM_LINK_IN_BIO}`);
  assert.equal(overwritten.instagram?.edited, false);
});

test("client and server caption validation stay in parity", () => {
  const invalidIg = { instagram: { text: "Check https://example.com #a #b #c #d #e #f", edited: true } };
  assert.equal(validateSocialCaption("instagram", invalidIg.instagram.text).valid, false);
  assert.equal(socialCaptionsSchema.safeParse(invalidIg).success, false);

  const validBoth = {
    instagram: { text: `Warm hello from the studio. #new\n\n${INSTAGRAM_LINK_IN_BIO}`, edited: true },
    facebook: { text: "Warm hello from the studio. #new", edited: true },
  };
  assert.equal(validateSocialCaption("instagram", validBoth.instagram.text).valid, true);
  assert.equal(validateSocialCaption("facebook", validBoth.facebook.text).valid, true);
  assert.equal(socialCaptionsSchema.safeParse(validBoth).success, true);
});
