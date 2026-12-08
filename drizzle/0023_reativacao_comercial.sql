CREATE TABLE `crm_reactivation_drafts` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`document` text NOT NULL,
	`revision` integer NOT NULL,
	FOREIGN KEY (`owner`) REFERENCES `crm_members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `crm_reactivation_events` (
	`id` text PRIMARY KEY NOT NULL,
	`company` text NOT NULL,
	`run` text,
	`author` text NOT NULL,
	`at` text NOT NULL,
	`kind` text NOT NULL,
	`document` text NOT NULL,
	`fingerprint` text NOT NULL,
	FOREIGN KEY (`company`) REFERENCES `crm_accounts`(`company`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`run`) REFERENCES `crm_reactivation_runs`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`author`) REFERENCES `crm_members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `crm_reactivation_history` ON `crm_reactivation_events` (`run`,`at`,`id`);--> statement-breakpoint
CREATE TABLE `crm_reactivation_links` (
	`run` text PRIMARY KEY NOT NULL,
	`deal` text NOT NULL,
	`author` text NOT NULL,
	`at` text NOT NULL,
	FOREIGN KEY (`run`) REFERENCES `crm_reactivation_runs`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`deal`) REFERENCES `crm_deals`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`author`) REFERENCES `crm_members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `crm_reactivation_deal` ON `crm_reactivation_links` (`deal`);--> statement-breakpoint
CREATE TABLE `crm_reactivation_occurrences` (
	`run` text NOT NULL,
	`step` integer NOT NULL,
	`due` text NOT NULL,
	`status` text NOT NULL,
	PRIMARY KEY(`run`, `step`),
	FOREIGN KEY (`run`) REFERENCES `crm_reactivation_runs`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `crm_reactivation_current_step` ON `crm_reactivation_occurrences` (`run`) WHERE status='pending';--> statement-breakpoint
CREATE INDEX `crm_reactivation_due` ON `crm_reactivation_occurrences` (`status`,`due`);--> statement-breakpoint
CREATE TABLE `crm_reactivation_profiles` (
	`company` text PRIMARY KEY NOT NULL,
	`previousDeal` text NOT NULL,
	`contact` text NOT NULL,
	`ended` text NOT NULL,
	`reason` text NOT NULL,
	`priority` text NOT NULL,
	`channels` text NOT NULL,
	`permission` text NOT NULL,
	`evidence` text NOT NULL,
	`author` text NOT NULL,
	`updated` text NOT NULL,
	`revision` integer NOT NULL,
	FOREIGN KEY (`company`) REFERENCES `crm_accounts`(`company`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`previousDeal`) REFERENCES `crm_deals`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`contact`) REFERENCES `crm_contacts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`author`) REFERENCES `crm_members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `crm_reactivation_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`company` text NOT NULL,
	`contact` text NOT NULL,
	`owner` text NOT NULL,
	`program` text NOT NULL,
	`status` text NOT NULL,
	`step` integer NOT NULL,
	`revision` integer NOT NULL,
	`started` text NOT NULL,
	`updated` text NOT NULL,
	FOREIGN KEY (`company`) REFERENCES `crm_accounts`(`company`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`contact`) REFERENCES `crm_contacts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`owner`) REFERENCES `crm_members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `crm_reactivation_live` ON `crm_reactivation_runs` (`company`) WHERE status IN ('active','paused');--> statement-breakpoint
CREATE INDEX `crm_reactivation_company` ON `crm_reactivation_runs` (`company`,`updated`,`id`);