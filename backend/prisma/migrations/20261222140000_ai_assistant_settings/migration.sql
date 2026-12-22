-- AI matter assistant: per-firm opt-in. Additive only; existing firms start with the assistant OFF.
-- No new table, so no new RLS policy or grant is needed: "organizations" already has both.
ALTER TABLE "organizations"
  ADD COLUMN "aiAssistantEnabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "aiIncludePartyNames" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "aiSettingsUpdatedAt" TIMESTAMP(3),
  ADD COLUMN "aiSettingsUpdatedById" UUID;
