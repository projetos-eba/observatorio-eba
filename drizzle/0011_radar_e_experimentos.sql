CREATE TABLE `experiment_decisions` (
	`experiment` text NOT NULL,
	`decision` text NOT NULL,
	`company` text NOT NULL,
	`member` text NOT NULL,
	`linkedAt` text NOT NULL,
	PRIMARY KEY(`experiment`, `decision`),
	FOREIGN KEY (`company`) REFERENCES `crm_accounts`(`company`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member`) REFERENCES `crm_members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `experiment_decisions_company` ON `experiment_decisions` (`company`);--> statement-breakpoint
CREATE TABLE `radar_news` (
	`id` text PRIMARY KEY NOT NULL,
	`collector` text NOT NULL,
	`groupId` text NOT NULL,
	`url` text NOT NULL,
	`title` text NOT NULL,
	`summary` text NOT NULL,
	`source` text NOT NULL,
	`sourceDate` text NOT NULL,
	`firstSeen` text NOT NULL,
	`lastSeen` text NOT NULL,
	`relevance` integer NOT NULL,
	`reason` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `radar_news_url_unique` ON `radar_news` (`url`);--> statement-breakpoint
CREATE INDEX `radar_news_published` ON `radar_news` (`sourceDate`,`id`);--> statement-breakpoint
CREATE INDEX `radar_news_group` ON `radar_news` (`groupId`,`sourceDate`);--> statement-breakpoint
CREATE TABLE `radar_news_runs` (
	`slot` text PRIMARY KEY NOT NULL,
	`started` text NOT NULL,
	`finished` text NOT NULL,
	`data` text NOT NULL
);
