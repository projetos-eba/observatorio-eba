CREATE TABLE `performance_google_grants` (
	`id` text PRIMARY KEY NOT NULL,
	`member` text NOT NULL,
	`company` text NOT NULL,
	`provider` text NOT NULL,
	`expires` text NOT NULL,
	`taken` integer DEFAULT 0 NOT NULL,
	`secret` text
);
--> statement-breakpoint
CREATE TABLE `performance_imports` (
	`source` text NOT NULL,
	`fromDay` text NOT NULL,
	`throughDay` text NOT NULL,
	PRIMARY KEY(`source`, `fromDay`),
	FOREIGN KEY (`source`) REFERENCES `performance_sources`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `radar_news_runs` ADD `trigger` text DEFAULT 'unknown' NOT NULL;