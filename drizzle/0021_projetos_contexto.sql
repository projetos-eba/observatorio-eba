CREATE TABLE `internal_tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`project` text NOT NULL,
	`owner` text NOT NULL,
	`title` text NOT NULL,
	`kind` text NOT NULL,
	`status` text NOT NULL,
	`due` text NOT NULL,
	`estimate` integer,
	`actual` integer,
	`completed` text,
	`revision` integer NOT NULL,
	FOREIGN KEY (`project`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`owner`) REFERENCES `crm_members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `internal_tasks_project` ON `internal_tasks` (`project`,`due`,`id`);--> statement-breakpoint
CREATE TABLE `project_action_origins` (
	`id` text PRIMARY KEY NOT NULL,
	`project` text NOT NULL,
	`author` text NOT NULL,
	`kind` text NOT NULL,
	`scope` text NOT NULL,
	`source` text NOT NULL,
	`source_kind` text NOT NULL,
	`source_scope` text NOT NULL,
	`fingerprint` text NOT NULL,
	FOREIGN KEY (`project`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`author`) REFERENCES `crm_members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `project_action_origins_project` ON `project_action_origins` (`project`);--> statement-breakpoint
CREATE INDEX `project_action_origins_source` ON `project_action_origins` (`source_kind`,`source_scope`,`source`);--> statement-breakpoint
CREATE INDEX `project_action_origins_experiment` ON `project_action_origins` (`kind`,`id`);--> statement-breakpoint
CREATE TABLE `project_events` (
	`command` text PRIMARY KEY NOT NULL,
	`project` text NOT NULL,
	`author` text NOT NULL,
	`action` text NOT NULL,
	`detail` text DEFAULT '' NOT NULL,
	`target` text DEFAULT '' NOT NULL,
	`at` text NOT NULL,
	FOREIGN KEY (`project`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`author`) REFERENCES `crm_members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `project_events_history` ON `project_events` (`project`,`at`,`command`);--> statement-breakpoint
CREATE TABLE `project_links` (
	`project` text NOT NULL,
	`kind` text NOT NULL,
	`scope` text NOT NULL,
	`target` text NOT NULL,
	`linked` integer NOT NULL,
	`revision` integer NOT NULL,
	`command` text NOT NULL,
	PRIMARY KEY(`project`, `kind`, `scope`, `target`),
	FOREIGN KEY (`project`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `project_links_reverse` ON `project_links` (`kind`,`scope`,`target`,`project`);--> statement-breakpoint
CREATE TABLE `project_members` (
	`project` text NOT NULL,
	`member` text NOT NULL,
	PRIMARY KEY(`project`, `member`),
	FOREIGN KEY (`project`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member`) REFERENCES `crm_members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `project_members_lookup` ON `project_members` (`member`,`project`);--> statement-breakpoint
CREATE TABLE `project_plans` (
	`id` text PRIMARY KEY NOT NULL,
	`project` text NOT NULL,
	`author` text NOT NULL,
	`title` text NOT NULL,
	`objective` text NOT NULL,
	`steps` text NOT NULL,
	`revision` integer NOT NULL,
	FOREIGN KEY (`project`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`author`) REFERENCES `crm_members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `projects` (
	`id` text PRIMARY KEY NOT NULL,
	`creator` text NOT NULL,
	`type` text NOT NULL,
	`owner` text NOT NULL,
	`company` text,
	`title` text NOT NULL,
	`objective` text NOT NULL,
	`category` text NOT NULL,
	`due` text NOT NULL,
	`status` text NOT NULL,
	`previous_status` text,
	`deliveries` text DEFAULT '[]' NOT NULL,
	`step` integer DEFAULT 0 NOT NULL,
	`revision` integer NOT NULL,
	`command` text NOT NULL,
	`created` text NOT NULL,
	`updated` text NOT NULL,
	FOREIGN KEY (`creator`) REFERENCES `crm_members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`owner`) REFERENCES `crm_members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`company`) REFERENCES `crm_accounts`(`company`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `projects_owner_status` ON `projects` (`owner`,`status`);--> statement-breakpoint
CREATE INDEX `projects_company_status` ON `projects` (`company`,`status`);--> statement-breakpoint
CREATE TABLE `task_details` (
	`task` text PRIMARY KEY NOT NULL,
	`description` text NOT NULL,
	`priority` text NOT NULL,
	`checklist` text NOT NULL
);
