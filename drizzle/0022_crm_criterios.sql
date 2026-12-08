CREATE TABLE `crm_canva_jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`deal` text NOT NULL,
	`owner` text NOT NULL,
	`provider` text,
	`url` text,
	FOREIGN KEY (`owner`) REFERENCES `crm_members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `crm_goal_versions` (
	`origin` text NOT NULL,
	`start` text NOT NULL,
	`end` text NOT NULL,
	`version` integer NOT NULL,
	`document` text NOT NULL,
	`author` text NOT NULL,
	`updated` text NOT NULL,
	PRIMARY KEY(`origin`, `start`, `end`, `version`),
	FOREIGN KEY (`author`) REFERENCES `crm_members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `crm_opportunity_details` (
	`deal` text PRIMARY KEY NOT NULL,
	`document` text NOT NULL,
	FOREIGN KEY (`deal`) REFERENCES `crm_deals`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `crm_opportunity_drafts` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`revision` integer NOT NULL,
	`document` text NOT NULL,
	`updated` text NOT NULL,
	FOREIGN KEY (`owner`) REFERENCES `crm_members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `crm_opportunity_drafts_owner` ON `crm_opportunity_drafts` (`owner`,`updated`);--> statement-breakpoint
CREATE TABLE `crm_template_versions` (
	`scope` text NOT NULL,
	`version` integer NOT NULL,
	`document` text NOT NULL,
	`author` text NOT NULL,
	`updated` text NOT NULL,
	PRIMARY KEY(`scope`, `version`),
	FOREIGN KEY (`author`) REFERENCES `crm_members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
ALTER TABLE `crm_activities` ADD `sourceAtEvent` text;--> statement-breakpoint
ALTER TABLE `crm_activities` ADD `commercialData` text;--> statement-breakpoint
CREATE INDEX `crm_activity_conversion` ON `crm_activities` (`at`,`deal`) WHERE enteredStage IS NOT NULL OR kind IN ('Atualização','Cadastro','Venda ganha','Perda');