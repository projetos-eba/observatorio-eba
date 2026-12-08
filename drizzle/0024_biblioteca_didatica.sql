CREATE TABLE `library_collection_entries` (
	`collection` text NOT NULL,
	`target` text NOT NULL,
	PRIMARY KEY(`collection`, `target`),
	FOREIGN KEY (`collection`) REFERENCES `library_collections`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `library_collections` (
	`id` text PRIMARY KEY NOT NULL,
	`member` text NOT NULL,
	`brand` text NOT NULL,
	`title` text NOT NULL,
	`archived` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`member`) REFERENCES `crm_members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `library_collection_owner` ON `library_collections` (`member`,`brand`,`archived`);--> statement-breakpoint
CREATE TABLE `library_drafts` (
	`published` integer DEFAULT 0 NOT NULL,
	`member` text NOT NULL,
	`brand` text NOT NULL,
	`id` text NOT NULL,
	`base` integer NOT NULL,
	`revision` integer NOT NULL,
	`data` text NOT NULL,
	`updated` text NOT NULL,
	PRIMARY KEY(`member`, `brand`, `id`),
	FOREIGN KEY (`member`) REFERENCES `crm_members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `library_reading` (
	`member` text NOT NULL,
	`brand` text NOT NULL,
	`id` text NOT NULL,
	`version` integer NOT NULL,
	`later` integer DEFAULT 0 NOT NULL,
	`position` text DEFAULT '' NOT NULL,
	`progress` integer DEFAULT 0 NOT NULL,
	`completed` integer DEFAULT 0 NOT NULL,
	`checks` text DEFAULT '{}' NOT NULL,
	`updated` text NOT NULL,
	PRIMARY KEY(`member`, `brand`, `id`, `version`),
	FOREIGN KEY (`member`) REFERENCES `crm_members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `library_reading_recent` ON `library_reading` (`member`,`brand`,`updated`);