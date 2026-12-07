CREATE TABLE `space_note_templates` (
	`id` text PRIMARY KEY NOT NULL,
	`member` text NOT NULL,
	`name` text NOT NULL,
	`structure` text NOT NULL,
	FOREIGN KEY (`member`) REFERENCES `crm_members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `space_note_templates_member` ON `space_note_templates` (`member`,`name`);--> statement-breakpoint
CREATE TABLE `workspace_bookmarks` (
	`member` text NOT NULL,
	`kind` text NOT NULL,
	`scope` text NOT NULL,
	`target` text NOT NULL,
	`favorite` integer DEFAULT 0 NOT NULL,
	`opened` text DEFAULT '' NOT NULL,
	PRIMARY KEY(`member`, `kind`, `scope`, `target`),
	FOREIGN KEY (`member`) REFERENCES `crm_members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `workspace_bookmarks_recent` ON `workspace_bookmarks` (`member`,`opened`);--> statement-breakpoint
CREATE TABLE `workspace_weekly_reviews` (
	`member` text NOT NULL,
	`week` text NOT NULL,
	`section` text NOT NULL,
	`reviewed` integer NOT NULL,
	PRIMARY KEY(`member`, `week`, `section`),
	FOREIGN KEY (`member`) REFERENCES `crm_members`(`id`) ON UPDATE no action ON DELETE no action
);
