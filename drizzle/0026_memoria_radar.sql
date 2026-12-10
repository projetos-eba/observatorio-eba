CREATE TABLE `radar_experiment_versions` (
	`id` text NOT NULL,
	`revision` integer NOT NULL,
	`author` text NOT NULL,
	`data` text NOT NULL,
	`created` text NOT NULL,
	PRIMARY KEY(`id`, `revision`)
);
--> statement-breakpoint
CREATE TABLE `radar_material_origins` (
	`material` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`origin` text NOT NULL,
	`revision` integer NOT NULL,
	`author` text NOT NULL,
	`created` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `radar_material_origin_lookup` ON `radar_material_origins` (`kind`,`origin`);
--> statement-breakpoint
CREATE TRIGGER `radar_experiment_created` AFTER INSERT ON `store_entries`
WHEN NEW.collection='tests' AND json_extract(NEW.data,'$.flow')=1
BEGIN
  INSERT OR IGNORE INTO radar_experiment_versions(id,revision,author,data,created)
  VALUES(NEW.id,NEW.revision,json_extract(NEW.data,'$.author'),NEW.data,json_extract(NEW.data,'$.updated'));
END;
--> statement-breakpoint
CREATE TRIGGER `radar_experiment_updated` AFTER UPDATE ON `store_entries`
WHEN NEW.collection='tests' AND json_extract(NEW.data,'$.flow')=1
BEGIN
  INSERT INTO radar_experiment_versions(id,revision,author,data,created)
  VALUES(NEW.id,NEW.revision,json_extract(NEW.data,'$.author'),NEW.data,json_extract(NEW.data,'$.updated'));
END;
