CREATE TABLE `execution_occurrences` (
	`series` text NOT NULL,
	`day` text NOT NULL,
	`task` text NOT NULL,
	PRIMARY KEY(`series`, `day`)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `execution_occurrences_task_unique` ON `execution_occurrences` (`task`);--> statement-breakpoint
CREATE TABLE `execution_personal_tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`creator` text NOT NULL,
	`owner` text NOT NULL,
	`title` text NOT NULL,
	`kind` text DEFAULT 'Solicitação' NOT NULL,
	`status` text DEFAULT 'A fazer' NOT NULL,
	`due` text DEFAULT '' NOT NULL,
	`estimate` integer,
	`actual` integer,
	`completed` text,
	`revision` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`creator`) REFERENCES `crm_members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`owner`) REFERENCES `crm_members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `execution_personal_owner_due` ON `execution_personal_tasks` (`owner`,`due`);--> statement-breakpoint
CREATE TABLE `execution_records` (
	`kind` text NOT NULL,
	`id` text NOT NULL,
	`revision` integer NOT NULL,
	`company` text DEFAULT '' NOT NULL,
	`project` text DEFAULT '' NOT NULL,
	`task` text DEFAULT '' NOT NULL,
	`member` text DEFAULT '' NOT NULL,
	`period` text DEFAULT '' NOT NULL,
	`actor` text NOT NULL,
	`command` text NOT NULL,
	`fingerprint` text NOT NULL,
	`created` text NOT NULL,
	`data` text NOT NULL,
	PRIMARY KEY(`kind`, `id`, `revision`),
	FOREIGN KEY (`actor`) REFERENCES `crm_members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `execution_records_command_unique` ON `execution_records` (`command`);--> statement-breakpoint
CREATE INDEX `execution_records_kind_period` ON `execution_records` (`kind`,`period`);--> statement-breakpoint
CREATE INDEX `execution_records_kind_task` ON `execution_records` (`kind`,`task`);