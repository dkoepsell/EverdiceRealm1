-- Companions follow 5e: they level with the party, spend Hit Dice on short
-- rests and make death saving throws. Additive and idempotent: safe to re-run.
-- Run by hand (never db:push on prod): psql everdice -f scripts/migrations/008-companion-5e.sql
ALTER TABLE campaign_npcs ADD COLUMN IF NOT EXISTS level integer;
ALTER TABLE campaign_npcs ADD COLUMN IF NOT EXISTS hit_dice_remaining integer;
ALTER TABLE campaign_npcs ADD COLUMN IF NOT EXISTS death_save_successes integer DEFAULT 0;
ALTER TABLE campaign_npcs ADD COLUMN IF NOT EXISTS death_save_failures integer DEFAULT 0;
