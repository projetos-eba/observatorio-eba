CREATE TABLE `performance_google_authorizations` (
	`provider` text PRIMARY KEY NOT NULL,
	`credential` text NOT NULL,
	`generation` text NOT NULL,
	`authorizedAt` text NOT NULL,
	`expired` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `performance_google_settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`credential` text NOT NULL,
	`revision` integer NOT NULL,
	`updatedAt` text NOT NULL,
	`updatedBy` text NOT NULL
);
--> statement-breakpoint
ALTER TABLE `performance_google_grants` ADD `agencyRevision` integer;
--> statement-breakpoint
ALTER TABLE `performance_sources` ADD `googleShared` integer DEFAULT 0 NOT NULL;
