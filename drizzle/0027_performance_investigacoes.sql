CREATE TABLE `performance_p12_versions` (
	`company` text NOT NULL,
	`kind` text NOT NULL,
	`id` text NOT NULL,
	`revision` integer NOT NULL,
	`command` text NOT NULL,
	`fingerprint` text NOT NULL,
	`author` text NOT NULL,
	`created` text NOT NULL,
	`data` text NOT NULL,
	PRIMARY KEY(`company`, `kind`, `id`, `revision`),
	FOREIGN KEY (`company`) REFERENCES `crm_accounts`(`company`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`author`) REFERENCES `crm_members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `performance_p12_versions_command_unique` ON `performance_p12_versions` (`command`);--> statement-breakpoint
CREATE INDEX `performance_p12_account_history` ON `performance_p12_versions` (`company`,`kind`,`created`);--> statement-breakpoint
CREATE TABLE `performance_pico_links` (
	`company` text NOT NULL,
	`investigation` text NOT NULL,
	`revision` integer NOT NULL,
	`decision` text NOT NULL,
	`version` integer NOT NULL,
	PRIMARY KEY(`company`, `investigation`),
	FOREIGN KEY (`company`) REFERENCES `crm_accounts`(`company`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`decision`,`version`) REFERENCES `carteira_decisions`(`id`,`version`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `performance_pico_links_decision_unique` ON `performance_pico_links` (`decision`);