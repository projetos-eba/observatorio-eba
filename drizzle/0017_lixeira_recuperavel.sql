CREATE TABLE `workspace_lifecycle_events` (
	`command` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`scope` text NOT NULL,
	`target` text NOT NULL,
	`revision` integer NOT NULL,
	`action` text NOT NULL,
	`author` text NOT NULL,
	`at` text NOT NULL,
	`fingerprint` text NOT NULL,
	FOREIGN KEY (`author`) REFERENCES `crm_members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `workspace_lifecycle_revision` ON `workspace_lifecycle_events` (`kind`,`scope`,`target`,`revision`);--> statement-breakpoint
CREATE INDEX `workspace_lifecycle_listing` ON `workspace_lifecycle_events` (`at`,`command`);
--> statement-breakpoint
CREATE VIEW workspace_item_state AS
SELECT e.* FROM workspace_lifecycle_events e
WHERE NOT EXISTS (
  SELECT 1 FROM workspace_lifecycle_events later
  WHERE later.kind=e.kind AND later.scope=e.scope AND later.target=e.target AND later.revision>e.revision
);
--> statement-breakpoint
CREATE VIEW workspace_archived AS SELECT * FROM workspace_item_state WHERE action='archive';
--> statement-breakpoint
CREATE VIEW workspace_archived_clients AS SELECT target AS company, 'conta:'||target AS brand, at FROM workspace_archived WHERE kind='client' AND scope='';
--> statement-breakpoint
CREATE TRIGGER workspace_archive_effects
AFTER INSERT ON workspace_lifecycle_events
WHEN NEW.action='archive'
BEGIN
  UPDATE performance_sources SET generation=lower(hex(randomblob(16))),lock=''
    WHERE NEW.kind='client' AND company=NEW.target;
  UPDATE creative_jobs SET
      state=CASE WHEN state='running' THEN 'review' ELSE 'failed' END,
      updated=NEW.at,
      output=json_object('message',CASE WHEN state='running'
        THEN 'Item na Lixeira. Confira o consumo da análise interrompida.'
        ELSE 'Item na Lixeira. Restaure o item antes de iniciar uma análise.' END)
    WHERE state IN ('queued','preparing','running') AND (
      (NEW.kind='client' AND brand='conta:'||NEW.target)
      OR (NEW.kind='material' AND brand=NEW.scope AND EXISTS (
        SELECT 1 FROM json_each(creative_jobs.input,'$.refs') ref WHERE json_extract(ref.value,'$.id')=NEW.target
        UNION ALL
        SELECT 1 FROM json_each(creative_jobs.input,'$.neighbors') ref WHERE json_extract(ref.value,'$.id')=NEW.target
      ))
    );
END;
--> statement-breakpoint
CREATE TRIGGER carteira_profiles_active_insert
BEFORE INSERT ON carteira_profiles
WHEN EXISTS (SELECT 1 FROM workspace_archived a WHERE a.kind='client' AND a.scope='' AND a.target=NEW.company)
BEGIN
  SELECT RAISE(ABORT, 'workspace_item_archived');
END;
--> statement-breakpoint
CREATE TRIGGER carteira_measures_active_insert
BEFORE INSERT ON carteira_measures
WHEN EXISTS (SELECT 1 FROM workspace_archived a WHERE a.kind='client' AND a.scope='' AND a.target=NEW.company)
BEGIN
  SELECT RAISE(ABORT, 'workspace_item_archived');
END;
--> statement-breakpoint
CREATE TRIGGER carteira_decisions_active_insert
BEFORE INSERT ON carteira_decisions
WHEN EXISTS (SELECT 1 FROM workspace_archived a WHERE a.kind='client' AND a.scope='' AND a.target=NEW.company)
BEGIN
  SELECT RAISE(ABORT, 'workspace_item_archived');
END;
--> statement-breakpoint
CREATE TRIGGER carteira_agenda_active_insert
BEFORE INSERT ON carteira_agenda
WHEN EXISTS (SELECT 1 FROM workspace_archived a WHERE a.kind='client' AND a.scope='' AND a.target=NEW.company)
BEGIN
  SELECT RAISE(ABORT, 'workspace_item_archived');
END;
--> statement-breakpoint
CREATE TRIGGER crm_handoffs_active_insert
BEFORE INSERT ON crm_handoffs
WHEN EXISTS (SELECT 1 FROM workspace_archived a WHERE a.kind='client' AND a.scope='' AND a.target=NEW.company)
BEGIN
  SELECT RAISE(ABORT, 'workspace_item_archived');
END;
--> statement-breakpoint
CREATE TRIGGER delivery_tasks_active_insert
BEFORE INSERT ON delivery_tasks
WHEN EXISTS (SELECT 1 FROM workspace_archived a WHERE a.kind='client' AND a.scope='' AND a.target=NEW.company)
BEGIN
  SELECT RAISE(ABORT, 'workspace_item_archived');
END;
--> statement-breakpoint
CREATE TRIGGER delivery_finance_active_insert
BEFORE INSERT ON delivery_finance
WHEN EXISTS (SELECT 1 FROM workspace_archived a WHERE a.kind='client' AND a.scope='' AND a.target=NEW.company)
BEGIN
  SELECT RAISE(ABORT, 'workspace_item_archived');
END;
--> statement-breakpoint
CREATE TRIGGER experiment_decisions_active_insert
BEFORE INSERT ON experiment_decisions
WHEN EXISTS (SELECT 1 FROM workspace_archived a WHERE a.kind='client' AND a.scope='' AND a.target=NEW.company)
BEGIN
  SELECT RAISE(ABORT, 'workspace_item_archived');
END;
--> statement-breakpoint
CREATE TRIGGER performance_targets_active_insert
BEFORE INSERT ON performance_targets
WHEN EXISTS (SELECT 1 FROM workspace_archived a WHERE a.kind='client' AND a.scope='' AND a.target=NEW.company)
BEGIN
  SELECT RAISE(ABORT, 'workspace_item_archived');
END;
--> statement-breakpoint
CREATE TRIGGER carteira_profiles_active_update
BEFORE UPDATE ON carteira_profiles
WHEN EXISTS (SELECT 1 FROM workspace_archived a WHERE a.kind='client' AND a.scope='' AND a.target=OLD.company) OR EXISTS (SELECT 1 FROM workspace_archived a WHERE a.kind='client' AND a.scope='' AND a.target=NEW.company)
BEGIN
  SELECT RAISE(ABORT, 'workspace_item_archived');
END;
--> statement-breakpoint
CREATE TRIGGER delivery_tasks_active_update
BEFORE UPDATE ON delivery_tasks
WHEN EXISTS (SELECT 1 FROM workspace_archived a WHERE a.kind='client' AND a.scope='' AND a.target=OLD.company) OR EXISTS (SELECT 1 FROM workspace_archived a WHERE a.kind='client' AND a.scope='' AND a.target=NEW.company)
BEGIN
  SELECT RAISE(ABORT, 'workspace_item_archived');
END;
--> statement-breakpoint
CREATE TRIGGER delivery_finance_active_update
BEFORE UPDATE ON delivery_finance
WHEN EXISTS (SELECT 1 FROM workspace_archived a WHERE a.kind='client' AND a.scope='' AND a.target=OLD.company) OR EXISTS (SELECT 1 FROM workspace_archived a WHERE a.kind='client' AND a.scope='' AND a.target=NEW.company)
BEGIN
  SELECT RAISE(ABORT, 'workspace_item_archived');
END;
--> statement-breakpoint
CREATE TRIGGER performance_targets_active_update
BEFORE UPDATE ON performance_targets
WHEN EXISTS (SELECT 1 FROM workspace_archived a WHERE a.kind='client' AND a.scope='' AND a.target=OLD.company) OR EXISTS (SELECT 1 FROM workspace_archived a WHERE a.kind='client' AND a.scope='' AND a.target=NEW.company)
BEGIN
  SELECT RAISE(ABORT, 'workspace_item_archived');
END;
--> statement-breakpoint
CREATE TRIGGER crm_deals_active_insert
BEFORE INSERT ON crm_deals
WHEN EXISTS (SELECT 1 FROM workspace_archived a WHERE a.kind='client' AND a.scope='' AND a.target=NEW.company)
BEGIN
  SELECT RAISE(ABORT, 'workspace_item_archived');
END;
--> statement-breakpoint
CREATE TRIGGER crm_deals_active_update
BEFORE UPDATE ON crm_deals
WHEN EXISTS (SELECT 1 FROM workspace_archived a WHERE a.kind='client' AND a.scope='' AND a.target=OLD.company) OR EXISTS (SELECT 1 FROM workspace_archived a WHERE a.kind='client' AND a.scope='' AND a.target=NEW.company)
BEGIN
  SELECT RAISE(ABORT, 'workspace_item_archived');
END;
--> statement-breakpoint
CREATE TRIGGER performance_sources_active_insert
BEFORE INSERT ON performance_sources
WHEN EXISTS (SELECT 1 FROM workspace_archived a WHERE a.kind='client' AND a.scope='' AND a.target=NEW.company)
BEGIN
  SELECT RAISE(ABORT, 'workspace_item_archived');
END;
--> statement-breakpoint
CREATE TRIGGER performance_sources_active_update
BEFORE UPDATE OF company,provider,resource,config,credential,googleShared,attempt ON performance_sources
WHEN EXISTS (SELECT 1 FROM workspace_archived a WHERE a.kind='client' AND a.scope='' AND a.target=OLD.company) OR EXISTS (SELECT 1 FROM workspace_archived a WHERE a.kind='client' AND a.scope='' AND a.target=NEW.company)
BEGIN
  SELECT RAISE(ABORT, 'workspace_item_archived');
END;
--> statement-breakpoint
CREATE TRIGGER experiment_decisions_active_delete
BEFORE DELETE ON experiment_decisions
WHEN EXISTS (SELECT 1 FROM workspace_archived a WHERE a.kind='client' AND a.scope='' AND a.target=OLD.company)
BEGIN
  SELECT RAISE(ABORT, 'workspace_item_archived');
END;
--> statement-breakpoint
CREATE TRIGGER crm_activities_active_insert
BEFORE INSERT ON crm_activities
WHEN EXISTS (SELECT 1 FROM workspace_archived a WHERE a.kind='client' AND a.scope='' AND a.target=(SELECT d.company FROM crm_deals d WHERE d.id=NEW.deal))
BEGIN
  SELECT RAISE(ABORT, 'workspace_item_archived');
END;
--> statement-breakpoint
CREATE TRIGGER integration_post_links_active_insert
BEFORE INSERT ON integration_post_links
WHEN EXISTS (SELECT 1 FROM workspace_archived_clients a WHERE a.brand=NEW.brand) OR EXISTS (SELECT 1 FROM workspace_archived a WHERE a.kind='piece' AND a.scope=NEW.brand AND a.target=(SELECT json_extract(p.data,'$.piece') FROM hub_entries p WHERE p.brand=NEW.brand AND p.kind='publication' AND p.id=NEW.publication ORDER BY p.version DESC LIMIT 1))
BEGIN
  SELECT RAISE(ABORT, 'workspace_item_archived');
END;
--> statement-breakpoint
CREATE TRIGGER hub_entries_active_insert
BEFORE INSERT ON hub_entries
WHEN EXISTS (SELECT 1 FROM workspace_archived_clients a WHERE a.brand=NEW.brand)
OR EXISTS (SELECT 1 FROM workspace_archived a WHERE a.kind='piece' AND a.scope=NEW.brand AND a.target=CASE
  WHEN NEW.kind IN ('piece','edition') THEN NEW.id
  WHEN NEW.kind IN ('publication','feedback') THEN json_extract(NEW.data,'$.piece')
END)
OR (NEW.kind='result' AND EXISTS (
  SELECT 1 FROM hub_entries p JOIN workspace_archived a
  ON a.kind='piece' AND a.scope=p.brand AND a.target=json_extract(p.data,'$.piece')
  WHERE p.brand=NEW.brand AND p.kind='publication'
    AND upper(json_extract(p.data,'$.code'))=upper(json_extract(NEW.data,'$.code'))
))
OR (NEW.kind='edition' AND NOT EXISTS (
  SELECT 1 FROM hub_entries prev WHERE prev.brand=NEW.brand AND prev.kind='edition' AND prev.id=NEW.id
) AND EXISTS (SELECT 1 FROM workspace_archived a WHERE a.kind='piece' AND a.scope=NEW.brand AND a.target=json_extract(NEW.data,'$.parent')))
OR (NEW.kind='edition' AND EXISTS (
  SELECT 1 FROM json_each(NEW.data,'$.library') ref JOIN workspace_archived a
  ON a.kind='material' AND a.scope=NEW.brand AND a.target=json_extract(ref.value,'$.id')
  WHERE NOT EXISTS (
    SELECT 1 FROM json_each((SELECT prev.data FROM hub_entries prev
      WHERE prev.brand=NEW.brand AND prev.kind='edition' AND prev.id=NEW.id
      ORDER BY prev.version DESC LIMIT 1),'$.library') prior
    WHERE json_extract(prior.value,'$.id')=a.target
      AND json_extract(prior.value,'$.version')=json_extract(ref.value,'$.version')
  )
))
BEGIN
  SELECT RAISE(ABORT, 'workspace_item_archived');
END;
--> statement-breakpoint
CREATE TRIGGER creative_materials_active_insert
BEFORE INSERT ON creative_materials
WHEN EXISTS (SELECT 1 FROM workspace_archived_clients a WHERE a.brand=NEW.brand)
OR EXISTS (SELECT 1 FROM workspace_archived a WHERE a.kind='material' AND a.scope=NEW.brand AND a.target=NEW.id)
OR EXISTS (
  SELECT 1 FROM json_each(NEW.data,'$.related') ref JOIN workspace_archived a
  ON a.kind='material' AND a.scope=NEW.brand AND a.target=ref.value
  WHERE NOT EXISTS (
    SELECT 1 FROM json_each((SELECT prev.data FROM creative_materials prev
      WHERE prev.brand=NEW.brand AND prev.id=NEW.id ORDER BY prev.version DESC LIMIT 1),'$.related') prior
    WHERE prior.value=a.target
  )
)
OR EXISTS (
  SELECT 1 FROM json_each(json_object(
    'publicationA',json_extract(NEW.data,'$.script.experiment.publicationA'),
    'publicationB',json_extract(NEW.data,'$.script.experiment.publicationB')
  )) ref JOIN hub_entries p ON p.brand=NEW.brand AND p.kind='publication' AND p.id=ref.value
  JOIN workspace_archived a ON a.kind='piece' AND a.scope=p.brand AND a.target=json_extract(p.data,'$.piece')
  WHERE ref.value IS NOT (SELECT json_extract(prev.data,'$.script.experiment.'||ref.key)
    FROM creative_materials prev WHERE prev.brand=NEW.brand AND prev.id=NEW.id ORDER BY prev.version DESC LIMIT 1)
)
BEGIN
  SELECT RAISE(ABORT, 'workspace_item_archived');
END;
--> statement-breakpoint
CREATE TRIGGER creative_jobs_active_insert
BEFORE INSERT ON creative_jobs
WHEN EXISTS (SELECT 1 FROM workspace_archived_clients a WHERE a.brand=NEW.brand)
OR EXISTS (
  SELECT 1 FROM json_each(NEW.input,'$.refs') ref JOIN workspace_archived a
  ON a.kind='material' AND a.scope=NEW.brand AND a.target=json_extract(ref.value,'$.id')
  UNION ALL
  SELECT 1 FROM json_each(NEW.input,'$.neighbors') ref JOIN workspace_archived a
  ON a.kind='material' AND a.scope=NEW.brand AND a.target=json_extract(ref.value,'$.id')
)
BEGIN
  SELECT RAISE(ABORT, 'workspace_item_archived');
END;
--> statement-breakpoint
CREATE TRIGGER carteira_minutes_active_insert
BEFORE INSERT ON carteira_minutes
WHEN EXISTS (
  SELECT 1 FROM json_each(NEW.data,'$.items') item
  JOIN workspace_archived_clients a ON a.company=json_extract(item.value,'$.company')
)
BEGIN
  SELECT RAISE(ABORT, 'workspace_item_archived');
END;
