CREATE TABLE `delivery_capacity` (
	`member` text NOT NULL,
	`week` text NOT NULL,
	`minutes` integer NOT NULL,
	PRIMARY KEY(`member`, `week`),
	FOREIGN KEY (`member`) REFERENCES `crm_members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `delivery_finance` (
	`company` text NOT NULL,
	`month` text NOT NULL,
	`revenue` integer NOT NULL,
	`costs` integer NOT NULL,
	`hourly` integer NOT NULL,
	PRIMARY KEY(`company`, `month`),
	FOREIGN KEY (`company`) REFERENCES `crm_accounts`(`company`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `delivery_tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`company` text NOT NULL,
	`deal` text,
	`owner` text NOT NULL,
	`title` text NOT NULL,
	`kind` text NOT NULL,
	`status` text NOT NULL,
	`due` text NOT NULL,
	`estimate` integer,
	`actual` integer,
	`completed` text,
	`revision` integer NOT NULL,
	FOREIGN KEY (`company`) REFERENCES `crm_accounts`(`company`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`deal`) REFERENCES `crm_handoffs`(`deal`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`owner`) REFERENCES `crm_members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `delivery_tasks_company_due` ON `delivery_tasks` (`company`,`due`);--> statement-breakpoint
CREATE INDEX `delivery_tasks_completed` ON `delivery_tasks` (`completed`,`company`);