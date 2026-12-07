CREATE TABLE `space_attachments` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`name` text NOT NULL,
	`mime` text NOT NULL,
	`size` integer NOT NULL,
	`hash` text NOT NULL,
	FOREIGN KEY (`owner`) REFERENCES `crm_members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `space_attachments_owner` ON `space_attachments` (`owner`);--> statement-breakpoint
CREATE TABLE `space_captures` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`url` text NOT NULL,
	`kind` text NOT NULL,
	`company` text,
	`tags` text NOT NULL,
	`attachment_ids` text NOT NULL,
	`search` text NOT NULL,
	`fingerprint` text NOT NULL,
	`created` text NOT NULL,
	`archived_at` text,
	FOREIGN KEY (`owner`) REFERENCES `crm_members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`company`) REFERENCES `crm_companies`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `space_captures_owner_created` ON `space_captures` (`owner`,`created`,`id`);--> statement-breakpoint
CREATE TABLE `space_conversions` (
	`capture` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`target` text NOT NULL,
	`scope` text NOT NULL,
	`completed` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`capture`) REFERENCES `space_captures`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `space_note_preferences` (
	`note` text NOT NULL,
	`member` text NOT NULL,
	`pinned` integer NOT NULL,
	`favorite` integer NOT NULL,
	PRIMARY KEY(`note`, `member`),
	FOREIGN KEY (`note`) REFERENCES `space_notes`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member`) REFERENCES `crm_members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `space_note_readers` (
	`note` text NOT NULL,
	`member` text NOT NULL,
	PRIMARY KEY(`note`, `member`),
	FOREIGN KEY (`note`) REFERENCES `space_notes`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member`) REFERENCES `crm_members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `space_note_readers_member` ON `space_note_readers` (`member`,`note`);--> statement-breakpoint
CREATE TABLE `space_note_versions` (
	`note` text NOT NULL,
	`revision` integer NOT NULL,
	`document` text NOT NULL,
	`search` text NOT NULL,
	`author` text NOT NULL,
	`at` text NOT NULL,
	PRIMARY KEY(`note`, `revision`),
	FOREIGN KEY (`note`) REFERENCES `space_notes`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`author`) REFERENCES `crm_members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `space_notes` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`capture` text,
	`created` text NOT NULL,
	`updated` text NOT NULL,
	`revision` integer NOT NULL,
	FOREIGN KEY (`owner`) REFERENCES `crm_members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`capture`) REFERENCES `space_captures`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `space_notes_owner_updated` ON `space_notes` (`owner`,`updated`);