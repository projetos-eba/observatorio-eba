CREATE TABLE `workspace_purge_files` (
	`key` text PRIMARY KEY NOT NULL,
	`command` text NOT NULL,
	`size` integer NOT NULL,
	FOREIGN KEY (`command`) REFERENCES `workspace_purges`(`command`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `workspace_purge_files_command` ON `workspace_purge_files` (`command`);--> statement-breakpoint
CREATE TABLE `workspace_purges` (
	`command` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`scope` text NOT NULL,
	`target` text NOT NULL,
	`title` text NOT NULL,
	`finished` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`command`) REFERENCES `workspace_lifecycle_events`(`command`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `workspace_purge_target` ON `workspace_purges` (`kind`,`scope`,`target`);--> statement-breakpoint
DROP VIEW workspace_archived;
--> statement-breakpoint
CREATE VIEW workspace_archived AS SELECT * FROM workspace_item_state WHERE action IN ('archive','purge');
--> statement-breakpoint
CREATE VIEW space_file_refs AS
  SELECT 'capture' kind,c.id target,f.value id
  FROM space_captures c JOIN json_each(c.attachment_ids) f
  UNION ALL
  SELECT 'note',v.note,f.value FROM space_note_versions v JOIN json_each(v.document,'$.attachmentIds') f
  UNION ALL
  SELECT 'note',v.note,json_extract(b.value,'$.attachment') FROM space_note_versions v
  JOIN json_each(v.document,'$.sections') s JOIN json_each(s.value,'$.blocks') b
  WHERE json_extract(b.value,'$.type')='image';
--> statement-breakpoint
CREATE VIEW library_file_refs AS
  SELECT brand,id,json_extract(data,'$.media.key') key,coalesce(json_extract(data,'$.media.size'),0) size FROM creative_materials
  WHERE json_extract(data,'$.media.key') IS NOT NULL
  UNION ALL
  SELECT brand,id,json_extract(data,'$.cover.key'),coalesce(json_extract(data,'$.cover.size'),0) FROM creative_materials
  WHERE json_extract(data,'$.cover.key') IS NOT NULL;
--> statement-breakpoint
CREATE TRIGGER space_capture_active_insert BEFORE INSERT ON space_captures
WHEN EXISTS (SELECT 1 FROM workspace_archived WHERE kind='capture' AND target=NEW.id)
 OR EXISTS (SELECT 1 FROM json_each(NEW.attachment_ids) j JOIN workspace_purge_files f ON f.key='meu-espaco/arquivo/'||j.value)
BEGIN SELECT RAISE(ABORT,'workspace_item_archived'); END;
--> statement-breakpoint
CREATE TRIGGER space_note_active_insert BEFORE INSERT ON space_notes
WHEN EXISTS (SELECT 1 FROM workspace_archived WHERE kind='note' AND target=NEW.id)
BEGIN SELECT RAISE(ABORT,'workspace_item_archived'); END;
--> statement-breakpoint
CREATE TRIGGER space_revision_active_insert BEFORE INSERT ON space_note_versions
WHEN EXISTS (SELECT 1 FROM workspace_archived WHERE kind='note' AND target=NEW.note)
 OR EXISTS (SELECT 1 FROM json_each(NEW.document,'$.attachmentIds') j JOIN workspace_purge_files f ON f.key='meu-espaco/arquivo/'||j.value)
 OR EXISTS (SELECT 1 FROM json_each(NEW.document,'$.sections') s JOIN json_each(s.value,'$.blocks') b
   JOIN workspace_purge_files f ON f.key='meu-espaco/arquivo/'||json_extract(b.value,'$.attachment')
   WHERE json_extract(b.value,'$.type')='image')
BEGIN SELECT RAISE(ABORT,'workspace_item_archived'); END;
--> statement-breakpoint
CREATE TRIGGER creative_material_files_active_insert BEFORE INSERT ON creative_materials
WHEN EXISTS (SELECT 1 FROM workspace_purge_files
  WHERE key IN (json_extract(NEW.data,'$.media.key'),json_extract(NEW.data,'$.cover.key')))
BEGIN SELECT RAISE(ABORT,'workspace_item_archived'); END;
--> statement-breakpoint
CREATE TRIGGER creative_upload_active_insert BEFORE INSERT ON creative_uploads
WHEN EXISTS (SELECT 1 FROM workspace_purge_files WHERE key=NEW.objectKey)
BEGIN SELECT RAISE(ABORT,'workspace_item_archived'); END;
