CREATE TABLE `workspace_access_events` (
	`command` text PRIMARY KEY NOT NULL,
	`member` text NOT NULL,
	`scope` text NOT NULL,
	`target` text NOT NULL,
	`action` text NOT NULL,
	`author` text NOT NULL,
	`at` text NOT NULL,
	FOREIGN KEY (`member`) REFERENCES `crm_members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`author`) REFERENCES `crm_members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `workspace_access_events_history` ON `workspace_access_events` (`at`,`command`);--> statement-breakpoint
CREATE TABLE `workspace_model_versions` (
	`kind` text NOT NULL,
	`revision` integer NOT NULL,
	`document` text NOT NULL,
	`command` text NOT NULL,
	`author` text NOT NULL,
	`at` text NOT NULL,
	PRIMARY KEY(`kind`, `revision`),
	FOREIGN KEY (`author`) REFERENCES `crm_members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `workspace_model_versions_command_unique` ON `workspace_model_versions` (`command`);--> statement-breakpoint
CREATE TABLE `workspace_setup` (
	`member` text PRIMARY KEY NOT NULL,
	`document` text NOT NULL,
	`revision` integer NOT NULL,
	`command` text NOT NULL,
	`updated` text NOT NULL,
	FOREIGN KEY (`member`) REFERENCES `crm_members`(`id`) ON UPDATE no action ON DELETE no action
);
