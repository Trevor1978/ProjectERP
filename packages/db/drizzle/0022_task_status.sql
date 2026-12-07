-- Task explicit status (same values as todo.status)
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'task' AND column_name = 'status'
  ) THEN
    ALTER TABLE "task" ADD COLUMN "status" text NOT NULL DEFAULT 'backlog';
  END IF;
END $$;
--> statement-breakpoint
UPDATE "task" SET "status" = 'done' WHERE "percent_complete" >= 100;
--> statement-breakpoint
UPDATE "task" SET "status" = 'in_progress' WHERE "percent_complete" > 0 AND "percent_complete" < 100;