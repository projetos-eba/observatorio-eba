CREATE TABLE `creative_jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`brand` text NOT NULL,
	`fingerprint` text NOT NULL,
	`provider` text NOT NULL,
	`month` text NOT NULL,
	`member` text NOT NULL,
	`reserved` integer NOT NULL,
	`charged` integer DEFAULT 0 NOT NULL,
	`state` text NOT NULL,
	`input` text NOT NULL,
	`output` text DEFAULT '' NOT NULL,
	`created` text NOT NULL,
	`updated` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `creative_job_once` ON `creative_jobs` (`brand`,`fingerprint`);--> statement-breakpoint
CREATE INDEX `creative_job_queue` ON `creative_jobs` (`state`,`created`);--> statement-breakpoint
CREATE TABLE `creative_materials` (
	`brand` text NOT NULL,
	`id` text NOT NULL,
	`version` integer NOT NULL,
	`title` text NOT NULL,
	`kind` text NOT NULL,
	`profile` text NOT NULL,
	`search` text NOT NULL,
	`data` text NOT NULL,
	`author` text NOT NULL,
	`created` text NOT NULL,
	PRIMARY KEY(`brand`, `id`, `version`)
);
--> statement-breakpoint
CREATE INDEX `creative_kind` ON `creative_materials` (`brand`,`kind`,`title`);--> statement-breakpoint
CREATE TABLE `creative_parts` (
	`upload` text NOT NULL,
	`part` integer NOT NULL,
	`etag` text NOT NULL,
	PRIMARY KEY(`upload`, `part`),
	FOREIGN KEY (`upload`) REFERENCES `creative_uploads`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `creative_providers` (
	`provider` text PRIMARY KEY NOT NULL,
	`secret` text NOT NULL,
	`monthlyCents` integer NOT NULL,
	`enabled` integer NOT NULL,
	`updatedBy` text NOT NULL,
	`updated` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `creative_uploads` (
	`id` text PRIMARY KEY NOT NULL,
	`brand` text NOT NULL,
	`member` text NOT NULL,
	`objectKey` text NOT NULL,
	`uploadId` text NOT NULL,
	`name` text NOT NULL,
	`mime` text NOT NULL,
	`size` integer NOT NULL,
	`created` text NOT NULL,
	`ready` integer DEFAULT 0 NOT NULL
);
