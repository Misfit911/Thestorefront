ALTER TABLE "ai_storage_ledger" DROP CONSTRAINT "ai_storage_ledger_kind_check";
--> statement-breakpoint
ALTER TABLE "ai_storage_ledger" ADD CONSTRAINT "ai_storage_ledger_kind_check" CHECK ("kind" IN ('original', 'catalogue', 'thumbnail', 'model'));
