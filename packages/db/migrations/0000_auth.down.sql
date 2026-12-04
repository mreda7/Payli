-- Reverts 0000_auth.sql. Tables that reference users go first; their indexes and foreign keys
-- go with them.
DROP TABLE "sessions";
--> statement-breakpoint
DROP TABLE "accounts";
--> statement-breakpoint
DROP TABLE "verifications";
--> statement-breakpoint
DROP TABLE "users";
