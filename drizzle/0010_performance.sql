CREATE TABLE `performance_daily` (
	`source` text NOT NULL,
	`day` text NOT NULL,
	`campaign` text NOT NULL,
	`data` text NOT NULL,
	PRIMARY KEY(`source`, `day`, `campaign`),
	FOREIGN KEY (`source`) REFERENCES `performance_sources`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `performance_reviews` (
	`company` text NOT NULL,
	`week` text NOT NULL,
	`generated` text NOT NULL,
	`data` text NOT NULL,
	PRIMARY KEY(`company`, `week`),
	FOREIGN KEY (`company`) REFERENCES `crm_accounts`(`company`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `performance_sources` (
	`id` text PRIMARY KEY NOT NULL,
	`company` text NOT NULL,
	`provider` text NOT NULL,
	`resource` text NOT NULL,
	`config` text NOT NULL,
	`credential` text,
	`generation` text NOT NULL,
	`synced` text DEFAULT '' NOT NULL,
	`fromDay` text DEFAULT '' NOT NULL,
	`throughDay` text DEFAULT '' NOT NULL,
	`attempt` text DEFAULT '' NOT NULL,
	`lock` text DEFAULT '' NOT NULL,
	`error` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`company`) REFERENCES `crm_accounts`(`company`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `performance_source_resource` ON `performance_sources` (`provider`,`resource`);--> statement-breakpoint
CREATE INDEX `performance_source_company` ON `performance_sources` (`company`,`provider`);--> statement-breakpoint
CREATE TABLE `performance_targets` (
	`company` text NOT NULL,
	`quarter` text NOT NULL,
	`metric` text NOT NULL,
	`target` integer NOT NULL,
	PRIMARY KEY(`company`, `quarter`, `metric`),
	FOREIGN KEY (`company`) REFERENCES `crm_accounts`(`company`) ON UPDATE no action ON DELETE no action
);
