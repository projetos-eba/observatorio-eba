CREATE TABLE `carteira_minute_decisions` (
	`minute` text NOT NULL,
	`decision` text NOT NULL,
	`version` integer NOT NULL,
	PRIMARY KEY(`minute`, `decision`, `version`),
	FOREIGN KEY (`decision`,`version`) REFERENCES `carteira_decisions`(`id`,`version`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `carteira_records` (
	`kind` text NOT NULL,
	`id` text NOT NULL,
	`revision` integer NOT NULL,
	`company` text NOT NULL,
	`creator` text NOT NULL,
	`author` text NOT NULL,
	`at` text NOT NULL,
	`command` text NOT NULL,
	`fingerprint` text NOT NULL,
	`data` text NOT NULL,
	PRIMARY KEY(`kind`, `id`, `revision`),
	FOREIGN KEY (`creator`) REFERENCES `crm_members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`author`) REFERENCES `crm_members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `carteira_records_command_unique` ON `carteira_records` (`command`);--> statement-breakpoint
CREATE INDEX `carteira_records_company` ON `carteira_records` (`company`,`kind`);--> statement-breakpoint
CREATE TABLE `carteira_task_links` (
	`task` text PRIMARY KEY NOT NULL,
	`minute` text NOT NULL,
	`commitment` text NOT NULL,
	`company` text NOT NULL,
	`decision` text,
	`project` text,
	FOREIGN KEY (`task`) REFERENCES `delivery_tasks`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`company`) REFERENCES `crm_accounts`(`company`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`project`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `carteira_task_links_commitment` ON `carteira_task_links` (`minute`,`commitment`);--> statement-breakpoint
CREATE TRIGGER carteira_records_active_insert
BEFORE INSERT ON carteira_records
WHEN NEW.company<>'' AND EXISTS (SELECT 1 FROM workspace_archived_clients WHERE company=NEW.company)
BEGIN
  SELECT RAISE(ABORT,'workspace_item_archived');
END;
