CREATE TABLE `workspace_return_goals` (
	`member` text NOT NULL,
	`week` text NOT NULL,
	`target` integer NOT NULL,
	PRIMARY KEY(`member`, `week`),
	FOREIGN KEY (`member`) REFERENCES `crm_members`(`id`) ON UPDATE no action ON DELETE no action
);
