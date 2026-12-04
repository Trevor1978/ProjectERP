-- Milestone 1: owner_bot, support_bots, kind, waiting_on
-- Idempotent: safe to run multiple times

-- Add project owner_bot and support_bots (nullable text)
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'project' AND column_name = 'owner_bot'
  ) THEN
    ALTER TABLE "project" ADD COLUMN "owner_bot" text;
  END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'project' AND column_name = 'support_bots'
  ) THEN
    ALTER TABLE "project" ADD COLUMN "support_bots" text;
  END IF;
END $$;
--> statement-breakpoint
-- Add project kind enum ('project' | 'proposal'), default 'project'
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'project' AND column_name = 'kind'
  ) THEN
    ALTER TABLE "project" ADD COLUMN "kind" text NOT NULL DEFAULT 'project';
  END IF;
END $$;
--> statement-breakpoint
-- Add todo waiting_on (nullable text)
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'todo' AND column_name = 'waiting_on'
  ) THEN
    ALTER TABLE "todo" ADD COLUMN "waiting_on" text;
  END IF;
END $$;
--> statement-breakpoint
-- Create internal client for proposals per organization (idempotent)
-- This runs every time but only inserts if the client does not exist
INSERT INTO "client" (id, organization_id, name, code, version, created_at, updated_at)
SELECT 
  gen_random_uuid(),
  id,
  'Internal / Proposals',
  'INTERNAL',
  0,
  NOW(),
  NOW()
FROM "organization"
WHERE NOT EXISTS (
  SELECT 1 FROM "client" 
  WHERE "client".organization_id = "organization".id 
  AND "client".name = 'Internal / Proposals'
)
ON CONFLICT DO NOTHING;
