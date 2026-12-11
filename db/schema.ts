import { sql } from "drizzle-orm";
import {
  index,
  uniqueIndex,
  integer,
  foreignKey,
  primaryKey,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";

export const collections = [
  "records",
  "tests",
  "insights",
  "settings",
] as const;

export const storeEntries = sqliteTable(
  "store_entries",
  {
    collection: text("collection", { enum: collections }).notNull(),
    id: text("id").notNull(),
    data: text("data", { mode: "json" })
      .$type<Record<string, unknown>>()
      .notNull(),
    revision: integer("revision").notNull(),
  },
  (table) => [primaryKey({ columns: [table.collection, table.id] })],
);

export const crmMembers = sqliteTable("crm_members", {
  id: text().primaryKey(),
  name: text().notNull(),
});
export const workspacePermissions = sqliteTable("workspace_permissions", {
  member: text().notNull().references(() => crmMembers.id),
  scope: text({ enum: ["admin", "account", "brand"] }).notNull(),
  target: text().notNull(),
  grantedBy: text().notNull().references(() => crmMembers.id),
  grantedAt: text().notNull(),
}, (t) => [primaryKey({ columns: [t.member, t.scope, t.target] })]);

export const integrationAudit = sqliteTable("integration_audit", {
  id: text().primaryKey(),
  brand: text().notNull(),
  provider: text().notNull(),
  resource: text().notNull(),
  action: text().notNull(),
  author: text().notNull().references(() => crmMembers.id),
  at: text().notNull(),
}, (t) => [index("integration_audit_history").on(t.brand, t.provider, t.at, t.id)]);
export const crmCompanies = sqliteTable("crm_companies", {
  id: text().primaryKey(),
  name: text().notNull(),
});
export const crmContacts = sqliteTable(
  "crm_contacts",
  {
    id: text().primaryKey(),
    name: text().notNull(),
    phone: text().notNull(),
    email: text().notNull(),
  },
  (t) => [
    uniqueIndex("crm_contact_email")
      .on(t.email)
      .where(sql`email <> ''`),
    uniqueIndex("crm_contact_phone")
      .on(t.phone)
      .where(sql`phone <> ''`),
  ],
);
export const crmDeals = sqliteTable("crm_deals", {
  id: text().primaryKey(),
  company: text().references(() => crmCompanies.id),
  contact: text().references(() => crmContacts.id),
  owner: text()
    .notNull()
    .references(() => crmMembers.id),
  stage: text().notNull(),
  status: text().notNull(),
  source: text().notNull(),
  service: text().notNull(),
  proposalUrl: text(),
  goal: text().notNull(),
  monthly: integer(),
  once: integer(),
  next: text().notNull(),
  due: text().notNull(),
  reason: text().notNull(),
  revision: integer().notNull(),
  updated: text().notNull(),
}, (t) => [index("crm_deals_company_owner").on(t.company, t.owner)]);
export const crmPeople = sqliteTable(
  "crm_people",
  {
    deal: text()
      .notNull()
      .references(() => crmDeals.id),
    contact: text()
      .notNull()
      .references(() => crmContacts.id),
  },
  (t) => [primaryKey({ columns: [t.deal, t.contact] })],
);
export const crmActivities = sqliteTable(
  "crm_activities",
  {
    id: text().primaryKey(),
    deal: text()
      .notNull()
      .references(() => crmDeals.id),
    revision: integer().notNull(),
    author: text()
      .notNull()
      .references(() => crmMembers.id),
    kind: text().notNull(),
    note: text().notNull(),
    at: text().notNull(),
    fingerprint: text(),
    enteredStage: text(),
    scheduledFor: text(),
  sourceAtEvent: text(),
  commercialData: text(),
  },
  (t) => [
    index("crm_activity_conversion").on(t.at, t.deal).where(sql`enteredStage IS NOT NULL OR kind IN ('Atualização','Cadastro','Venda ganha','Perda')`),
    uniqueIndex("crm_activity_revision").on(t.deal, t.revision),
    index("crm_activity_kind_revision").on(t.deal, t.kind, t.revision),
    index("crm_activity_period").on(t.at, t.id),
  ],
);
export const crmOpportunityDrafts = sqliteTable("crm_opportunity_drafts", {
  id: text().primaryKey().notNull(),
  owner: text().notNull().references(() => crmMembers.id),
  revision: integer().notNull(),
  document: text().notNull(),
  updated: text().notNull(),
}, (t) => [index("crm_opportunity_drafts_owner").on(t.owner, t.updated)]);

export const crmOpportunityDetails = sqliteTable("crm_opportunity_details", {
  deal: text().primaryKey().notNull().references(() => crmDeals.id),
  document: text().notNull(),
});

export const crmCanvaJobs = sqliteTable("crm_canva_jobs", {
  id: text().primaryKey().notNull(),
  deal: text().notNull(),
  owner: text().notNull().references(() => crmMembers.id),
  provider: text(),
  url: text(),
});

export const crmTemplateVersions = sqliteTable("crm_template_versions", {
  scope: text().notNull(),
  version: integer().notNull(),
  document: text().notNull(),
  author: text().notNull().references(() => crmMembers.id),
  updated: text().notNull(),
}, (t) => [primaryKey({ columns: [t.scope, t.version] })]);

export const crmGoalVersions = sqliteTable("crm_goal_versions", {
  origin: text().notNull(),
  start: text().notNull(),
  end: text().notNull(),
  version: integer().notNull(),
  document: text().notNull(),
  author: text().notNull().references(() => crmMembers.id),
  updated: text().notNull(),
}, (t) => [primaryKey({ columns: [t.origin, t.start, t.end, t.version] })]);

export const crmAccounts = sqliteTable("crm_accounts", {
  company: text()
    .primaryKey()
    .references(() => crmCompanies.id),
  since: text().notNull(),
});
export const crmHandoffs = sqliteTable("crm_handoffs", {
  deal: text()
    .primaryKey()
    .references(() => crmDeals.id),
  company: text()
    .notNull()
    .references(() => crmAccounts.company),
  lead: text()
    .notNull()
    .references(() => crmMembers.id),
  scope: text().notNull(),
  terms: text().notNull(),
  first: text().notNull(),
  date: text().notNull(),
});

export const carteiraCommands = sqliteTable("carteira_commands", {
  version: integer().primaryKey(),
  id: text().notNull().unique(),
  author: text()
    .notNull()
    .references(() => crmMembers.id),
  fingerprint: text().notNull(),
});

export const carteiraProfiles = sqliteTable("carteira_profiles", {
  company: text()
    .primaryKey()
    .references(() => crmAccounts.company),
  data: text().notNull(),
});

export const carteiraMeasures = sqliteTable(
  "carteira_measures",
  {
    company: text()
      .notNull()
      .references(() => crmAccounts.company),
    week: text().notNull(),
    version: integer()
      .notNull()
      .references(() => carteiraCommands.version),
    data: text().notNull(),
  },
  (t) => [primaryKey({ columns: [t.company, t.week, t.version] })],
);

export const carteiraDecisions = sqliteTable(
  "carteira_decisions",
  {
    id: text().notNull(),
    company: text()
      .notNull()
      .references(() => crmAccounts.company),
    version: integer()
      .notNull()
      .references(() => carteiraCommands.version),
    data: text().notNull(),
  },
  (t) => [primaryKey({ columns: [t.id, t.version] })],
);

export const carteiraAgenda = sqliteTable(
  "carteira_agenda",
  {
    week: text().notNull(),
    company: text()
      .notNull()
      .references(() => crmAccounts.company),
  },
  (t) => [primaryKey({ columns: [t.week, t.company] })],
);

export const carteiraMinutes = sqliteTable("carteira_minutes", {
  week: text().primaryKey(),
  data: text().notNull(),
});

export const hubCommands = sqliteTable("hub_commands", {
  version: integer().primaryKey(),
  id: text().notNull().unique(),
  author: text().notNull().references(() => crmMembers.id),
  fingerprint: text().notNull(),
});

export const hubEntries = sqliteTable("hub_entries", {
  brand: text().notNull(),
  kind: text().notNull(),
  id: text().notNull(),
  version: integer().notNull().references(() => hubCommands.version),
  data: text().notNull(),
}, table => [primaryKey({ columns: [table.brand, table.kind, table.id, table.version] })]);

export const integrationConnections = sqliteTable("integration_connections", {
  brand: text().notNull(),
  provider: text().notNull(),
  resource: text().notNull(),
  credential: text(),
  generation: text().notNull(),
  verifiedAt: text().notNull(),
  status: text().notNull(),
  error: text().notNull(),
  successDay: text().notNull(),
  retryAt: text().notNull(),
  attempts: integer().notNull(),
  lockId: text().notNull(),
  lockUntil: text().notNull(),
}, t => [primaryKey({ columns: [t.brand, t.provider] })]);

export const integrationResources = sqliteTable("integration_resources", {
  brand: text().notNull(),
  provider: text().notNull(),
  id: text().notNull(),
  data: text().notNull(),
  syncedAt: text().notNull(),
  fromDay: text().notNull(),
  throughDay: text().notNull(),
}, t => [primaryKey({ columns: [t.brand, t.provider, t.id] })]);

export const integrationReadings = sqliteTable("integration_readings", {
  brand: text().notNull(),
  provider: text().notNull(),
  resource: text().notNull(),
  day: text().notNull(),
  id: text().notNull(),
  data: text().notNull(),
}, t => [primaryKey({ columns: [t.brand, t.provider, t.resource, t.day, t.id] })]);

export const integrationRuns = sqliteTable("integration_runs", {
  id: text().primaryKey(),
  brand: text().notNull(),
  provider: text().notNull(),
  resource: text().notNull(),
  started: text().notNull(),
  finished: text().notNull(),
  trigger: text().notNull(),
  status: text().notNull(),
  detail: text().notNull(),
}, (t) => [index("integration_runs_history").on(t.brand, t.provider, t.started, t.id)]);

export const integrationPostLinks = sqliteTable("integration_post_links", {
  brand: text().notNull(),
  resource: text().notNull(),
  media: text().notNull(),
  publication: text().notNull(),
  author: text().notNull().references(() => crmMembers.id),
  at: text().notNull(),
}, t => [
  primaryKey({ columns: [t.brand, t.resource, t.media] }),
  uniqueIndex("integration_publication_unique").on(t.brand,t.publication),
]);

export const workspaceReturnGoals = sqliteTable("workspace_return_goals", {
  member: text().notNull().references(() => crmMembers.id),
  week: text().notNull(),
  target: integer().notNull(),
}, (t) => [primaryKey({ columns: [t.member, t.week] })]);

export const deliveryTasks = sqliteTable("delivery_tasks", {
  id: text().primaryKey(),
  company: text().notNull().references(() => crmAccounts.company),
  deal: text().references(() => crmHandoffs.deal),
  owner: text().notNull().references(() => crmMembers.id),
  title: text().notNull(),
  kind: text().notNull(),
  status: text().notNull(),
  due: text().notNull(),
  estimate: integer(),
  actual: integer(),
  completed: text(),
  revision: integer().notNull(),
}, (t) => [index("delivery_tasks_company_due").on(t.company, t.due), index("delivery_tasks_completed").on(t.completed, t.company)]);

export const deliveryCapacity = sqliteTable("delivery_capacity", {
  member: text().notNull().references(() => crmMembers.id),
  week: text().notNull(),
  minutes: integer().notNull(),
}, (t) => [primaryKey({ columns: [t.member, t.week] })]);

export const deliveryFinance = sqliteTable("delivery_finance", {
  company: text().notNull().references(() => crmAccounts.company),
  month: text().notNull(),
  revenue: integer().notNull(),
  costs: integer().notNull(),
  hourly: integer().notNull(),
  revision: integer().notNull().default(1),
}, (t) => [primaryKey({ columns: [t.company, t.month] })]);

export const performanceSources = sqliteTable("performance_sources", {
  id: text().primaryKey(),
  company: text().notNull().references(() => crmAccounts.company),
  provider: text().notNull(),
  resource: text().notNull(),
  config: text().notNull(),
  credential: text(),
  googleShared: integer().notNull().default(0),
  generation: text().notNull(),
  synced: text().notNull().default(""),
  fromDay: text().notNull().default(""),
  throughDay: text().notNull().default(""),
  attempt: text().notNull().default(""),
  lock: text().notNull().default(""),
  error: text().notNull().default(""),
}, (t) => [uniqueIndex("performance_source_resource").on(t.provider, t.resource), index("performance_source_company").on(t.company, t.provider)]);

export const performanceDaily = sqliteTable("performance_daily", {
  source: text().notNull().references(() => performanceSources.id, { onDelete: "cascade" }),
  day: text().notNull(),
  campaign: text().notNull(),
  data: text().notNull(),
}, (t) => [primaryKey({ columns: [t.source, t.day, t.campaign] })]);

export const performanceTargets = sqliteTable("performance_targets", {
  company: text().notNull().references(() => crmAccounts.company),
  quarter: text().notNull(),
  metric: text().notNull(),
  target: integer().notNull(),
}, (t) => [primaryKey({ columns: [t.company, t.quarter, t.metric] })]);

export const performanceReviews = sqliteTable("performance_reviews", {
  company: text().notNull().references(() => crmAccounts.company),
  week: text().notNull(),
  generated: text().notNull(),
  data: text().notNull(),
}, (t) => [primaryKey({ columns: [t.company, t.week] })]);

export const radarNews = sqliteTable("radar_news", {
  id: text().primaryKey(),
  collector: text().notNull(),
  groupId: text().notNull(),
  url: text().notNull().unique(),
  title: text().notNull(),
  summary: text().notNull(),
  source: text().notNull(),
  sourceDate: text().notNull(),
  firstSeen: text().notNull(),
  lastSeen: text().notNull(),
  relevance: integer().notNull(),
  reason: text().notNull(),
}, (t) => [index("radar_news_published").on(t.sourceDate, t.id), index("radar_news_group").on(t.groupId, t.sourceDate)]);

export const radarNewsRuns = sqliteTable("radar_news_runs", {
  trigger: text().notNull().default("unknown"),
  slot: text().primaryKey(),
  started: text().notNull(),
  finished: text().notNull(),
  data: text().notNull(),
});

export const experimentDecisions = sqliteTable("experiment_decisions", {
  experiment: text().notNull(),
  decision: text().notNull(),
  company: text().notNull().references(() => crmAccounts.company),
  member: text().notNull().references(() => crmMembers.id),
  linkedAt: text().notNull(),
}, (t) => [primaryKey({ columns: [t.experiment, t.decision] }), index("experiment_decisions_company").on(t.company)]);

export const performanceGoogleGrants = sqliteTable("performance_google_grants", {
  id: text().primaryKey(), member: text().notNull(), company: text().notNull(), provider: text().notNull(),
  expires: text().notNull(), taken: integer().notNull().default(0), secret: text(),
  agencyRevision: integer(),
});

export const performanceImports = sqliteTable("performance_imports", {
  source: text().notNull().references(() => performanceSources.id, { onDelete: "cascade" }),
  fromDay: text().notNull(), throughDay: text().notNull(),
}, (t) => [primaryKey({ columns: [t.source, t.fromDay] })]);

export const performanceGoogleSettings = sqliteTable("performance_google_settings", {
  id: integer().primaryKey(),
  email: text().notNull(),
  credential: text().notNull(),
  revision: integer().notNull(),
  updatedAt: text().notNull(),
  updatedBy: text().notNull(),
});

export const performanceGoogleAuthorizations = sqliteTable("performance_google_authorizations", {
  provider: text().primaryKey(),
  credential: text().notNull(),
  generation: text().notNull(),
  authorizedAt: text().notNull(),
  expired: integer().notNull().default(0),
});

export const creativeMaterials = sqliteTable("creative_materials", {
  brand: text().notNull(), id: text().notNull(), version: integer().notNull(),
  title: text().notNull(), kind: text().notNull(), profile: text().notNull(), search: text().notNull(),
  data: text().notNull(), author: text().notNull(), created: text().notNull(),
}, t => [primaryKey({columns:[t.brand,t.id,t.version]}), index("creative_kind").on(t.brand,t.kind,t.title)]);

export const creativeMuseKeys = sqliteTable("creative_muse_keys", {
  brand: text().primaryKey().notNull(),
  id: text().notNull(),
  digest: text().notNull(),
  created: text().notNull(),
  author: text().notNull(),
});

export const creativeUploads = sqliteTable("creative_uploads", {
  id: text().primaryKey(), brand: text().notNull(), member: text().notNull(), objectKey: text().notNull(),
  uploadId: text().notNull(), name: text().notNull(), mime: text().notNull(), size: integer().notNull(),
  created: text().notNull(), ready: integer().notNull().default(0),
});
export const creativeParts = sqliteTable("creative_parts", {
  upload: text().notNull().references(()=>creativeUploads.id,{onDelete:"cascade"}), part: integer().notNull(), etag: text().notNull(),
}, t=>[primaryKey({columns:[t.upload,t.part]})]);

export const creativeProviders = sqliteTable("creative_providers", {
  provider: text().primaryKey(), secret: text().notNull(), monthlyCents: integer().notNull(), enabled: integer().notNull(),
  updatedBy: text().notNull(), updated: text().notNull(),
});
export const creativeJobs = sqliteTable("creative_jobs", {
  id: text().primaryKey(), brand: text().notNull(), fingerprint: text().notNull(), provider: text().notNull(), month: text().notNull(),
  member: text().notNull(), reserved: integer().notNull(), charged: integer().notNull().default(0),
  state: text().notNull(), input: text().notNull(), output: text().notNull().default(''), created: text().notNull(), updated: text().notNull(),
}, t=>[uniqueIndex("creative_job_once").on(t.brand,t.fingerprint),index("creative_job_queue").on(t.state,t.created)]);

export const workspaceLifecycleEvents = sqliteTable("workspace_lifecycle_events", {
  command: text().primaryKey(),
  kind: text().$type<"client" | "piece" | "material" | "note" | "capture">().notNull(),
  scope: text().notNull(),
  target: text().notNull(),
  revision: integer().notNull(),
  action: text().$type<"archive" | "restore" | "purge">().notNull(),
  author: text().notNull().references(() => crmMembers.id),
  at: text().notNull(),
  fingerprint: text().notNull(),
}, (t) => [
  uniqueIndex("workspace_lifecycle_revision").on(t.kind, t.scope, t.target, t.revision),
  index("workspace_lifecycle_listing").on(t.at, t.command),
]);

export const spaceCaptures = sqliteTable("space_captures", {
  id: text().primaryKey(),
  owner: text().notNull().references(() => crmMembers.id),
  title: text().notNull(),
  body: text().notNull(),
  url: text().notNull(),
  kind: text().notNull(),
  company: text().references(() => crmCompanies.id),
  tags: text().notNull(),
  attachmentIds: text("attachment_ids").notNull(),
  search: text().notNull(),
  fingerprint: text().notNull(),
  created: text().notNull(),
  archivedAt: text("archived_at"),
}, (t) => [index("space_captures_owner_created").on(t.owner, t.created, t.id)]);

export const spaceNotes = sqliteTable("space_notes", {
  id: text().primaryKey(),
  owner: text().notNull().references(() => crmMembers.id),
  capture: text().references(() => spaceCaptures.id),
  created: text().notNull(),
  updated: text().notNull(),
  revision: integer().notNull(),
}, (t) => [index("space_notes_owner_updated").on(t.owner, t.updated)]);

export const spaceNoteVersions = sqliteTable("space_note_versions", {
  note: text().notNull().references(() => spaceNotes.id),
  revision: integer().notNull(),
  document: text().notNull(),
  search: text().notNull(),
  author: text().notNull().references(() => crmMembers.id),
  at: text().notNull(),
}, (t) => [primaryKey({columns: [t.note, t.revision]})]);

export const spaceNoteReaders = sqliteTable("space_note_readers", {
  note: text().notNull().references(() => spaceNotes.id),
  member: text().notNull().references(() => crmMembers.id),
}, (t) => [primaryKey({columns: [t.note, t.member]}), index("space_note_readers_member").on(t.member, t.note)]);

export const spaceNotePreferences = sqliteTable("space_note_preferences", {
  note: text().notNull().references(() => spaceNotes.id),
  member: text().notNull().references(() => crmMembers.id),
  pinned: integer().notNull(),
  favorite: integer().notNull(),
}, (t) => [primaryKey({columns: [t.note, t.member]})]);

export const spaceAttachments = sqliteTable("space_attachments", {
  id: text().primaryKey(),
  owner: text().notNull().references(() => crmMembers.id),
  name: text().notNull(),
  mime: text().notNull(),
  size: integer().notNull(),
  hash: text().notNull(),
}, (t) => [index("space_attachments_owner").on(t.owner)]);

export const spaceConversions = sqliteTable("space_conversions", {
  capture: text().primaryKey().references(() => spaceCaptures.id),
  kind: text().notNull(),
  target: text().notNull(),
  scope: text().notNull(),
  completed: integer().notNull().default(0),
});

export const workspacePurges = sqliteTable("workspace_purges", {
  command: text().primaryKey().references(() => workspaceLifecycleEvents.command),
  kind: text().notNull(),
  scope: text().notNull(),
  target: text().notNull(),
  title: text().notNull(),
  finished: integer().notNull().default(0),
}, (t) => [uniqueIndex("workspace_purge_target").on(t.kind, t.scope, t.target)]);

export const workspacePurgeFiles = sqliteTable("workspace_purge_files", {
  key: text().primaryKey(),
  command: text().notNull().references(() => workspacePurges.command),
  size: integer().notNull(),
}, (t) => [index("workspace_purge_files_command").on(t.command)]);

export const workspaceBookmarks = sqliteTable("workspace_bookmarks", {
  member: text().notNull().references(() => crmMembers.id),
  kind: text().notNull(),
  scope: text().notNull(),
  target: text().notNull(),
  favorite: integer().notNull().default(0),
  opened: text().notNull().default(""),
}, (t) => [
  primaryKey({ columns: [t.member, t.kind, t.scope, t.target] }),
  index("workspace_bookmarks_recent").on(t.member, t.opened),
]);

export const workspaceWeeklyReviews = sqliteTable("workspace_weekly_reviews", {
  member: text().notNull().references(() => crmMembers.id),
  week: text().notNull(),
  section: text().notNull(),
  reviewed: integer().notNull(),
}, (t) => [primaryKey({ columns: [t.member, t.week, t.section] })]);

export const spaceNoteTemplates = sqliteTable("space_note_templates", {
  id: text().primaryKey(),
  member: text().notNull().references(() => crmMembers.id),
  name: text().notNull(),
  structure: text().notNull(),
}, (t) => [index("space_note_templates_member").on(t.member, t.name)]);

export const projects = sqliteTable("projects", {
  id: text().primaryKey(),
  creator: text().notNull().references(() => crmMembers.id),
  type: text().notNull(),
  owner: text().notNull().references(() => crmMembers.id),
  company: text().references(() => crmAccounts.company),
  title: text().notNull(),
  objective: text().notNull(),
  category: text().notNull(),
  due: text().notNull(),
  status: text().notNull(),
  previousStatus: text("previous_status"),
  deliveries: text().notNull().default("[]"),
  step: integer().notNull().default(0),
  revision: integer().notNull(),
  command: text().notNull(),
  created: text().notNull(),
  updated: text().notNull(),
}, t => [index("projects_owner_status").on(t.owner, t.status), index("projects_company_status").on(t.company, t.status)]);

export const projectMembers = sqliteTable("project_members", {
  project: text().notNull().references(() => projects.id),
  member: text().notNull().references(() => crmMembers.id),
}, t => [primaryKey({ columns: [t.project, t.member] }), index("project_members_lookup").on(t.member, t.project)]);

export const projectLinks = sqliteTable("project_links", {
  project: text().notNull().references(() => projects.id),
  kind: text().notNull(),
  scope: text().notNull(),
  target: text().notNull(),
  linked: integer().notNull(),
  revision: integer().notNull(),
  command: text().notNull(),
}, t => [
  primaryKey({ columns: [t.project, t.kind, t.scope, t.target] }),
  index("project_links_reverse").on(t.kind, t.scope, t.target, t.project),
]);

export const projectEvents = sqliteTable("project_events", {
  command: text().primaryKey(),
  project: text().notNull().references(() => projects.id),
  author: text().notNull().references(() => crmMembers.id),
  action: text().notNull(),
  detail: text().notNull().default(""),
  target: text().notNull().default(""),
  at: text().notNull(),
}, t => [index("project_events_history").on(t.project, t.at, t.command)]);

export const internalTasks = sqliteTable("internal_tasks", {
  id: text().primaryKey(),
  project: text().notNull().references(() => projects.id),
  owner: text().notNull().references(() => crmMembers.id),
  title: text().notNull(),
  kind: text().notNull(),
  status: text().notNull(),
  due: text().notNull(),
  estimate: integer(),
  actual: integer(),
  completed: text(),
  revision: integer().notNull(),
}, t => [index("internal_tasks_project").on(t.project, t.due, t.id)]);

export const taskDetails = sqliteTable("task_details", {
  task: text().primaryKey(),
  description: text().notNull(),
  priority: text().notNull(),
  checklist: text().notNull(),
});

export const projectPlans = sqliteTable("project_plans", {
  id: text().primaryKey(),
  project: text().notNull().references(() => projects.id),
  author: text().notNull().references(() => crmMembers.id),
  title: text().notNull(),
  objective: text().notNull(),
  steps: text().notNull(),
  revision: integer().notNull(),
});

export const projectActionOrigins = sqliteTable("project_action_origins", {
  id: text().primaryKey(),
  project: text().notNull().references(() => projects.id),
  author: text().notNull().references(() => crmMembers.id),
  kind: text().notNull(),
  scope: text().notNull(),
  source: text().notNull(),
  sourceKind: text("source_kind").notNull(),
  sourceScope: text("source_scope").notNull(),
  fingerprint: text().notNull(),
}, t => [
  index("project_action_origins_project").on(t.project),
  index("project_action_origins_source").on(t.sourceKind, t.sourceScope, t.source),
  index("project_action_origins_experiment").on(t.kind, t.id),
]);

export const reactivationProfiles = sqliteTable("crm_reactivation_profiles", {
  company: text().primaryKey().notNull().references(() => crmAccounts.company),
  previousDeal: text().notNull().references(() => crmDeals.id),
  contact: text().notNull().references(() => crmContacts.id),
  ended: text().notNull(),
  reason: text().notNull(),
  priority: text().notNull(),
  channels: text().notNull(),
  permission: text().notNull(),
  evidence: text().notNull(),
  author: text().notNull().references(() => crmMembers.id),
  updated: text().notNull(),
  revision: integer().notNull(),
});

export const reactivationDrafts = sqliteTable("crm_reactivation_drafts", {
  id: text().primaryKey().notNull(),
  owner: text().notNull().references(() => crmMembers.id),
  document: text().notNull(),
  revision: integer().notNull(),
});

export const reactivationRuns = sqliteTable("crm_reactivation_runs", {
  id: text().primaryKey().notNull(),
  company: text().notNull().references(() => crmAccounts.company),
  contact: text().notNull().references(() => crmContacts.id),
  owner: text().notNull().references(() => crmMembers.id),
  program: text().notNull(),
  status: text().notNull(),
  step: integer().notNull(),
  revision: integer().notNull(),
  started: text().notNull(),
  updated: text().notNull(),
}, (t) => [uniqueIndex("crm_reactivation_live").on(t.company).where(sql`status IN ('active','paused')`),
  index("crm_reactivation_company").on(t.company, t.updated, t.id)]);

export const reactivationOccurrences = sqliteTable("crm_reactivation_occurrences", {
  run: text().notNull().references(() => reactivationRuns.id),
  step: integer().notNull(),
  due: text().notNull(),
  status: text().notNull(),
}, (t) => [primaryKey({ columns: [t.run, t.step] }),
  uniqueIndex("crm_reactivation_current_step").on(t.run).where(sql`status='pending'`),
  index("crm_reactivation_due").on(t.status, t.due)]);

export const reactivationEvents = sqliteTable("crm_reactivation_events", {
  id: text().primaryKey().notNull(),
  company: text().notNull().references(() => crmAccounts.company),
  run: text().references(() => reactivationRuns.id),
  author: text().notNull().references(() => crmMembers.id),
  at: text().notNull(),
  kind: text().notNull(),
  document: text().notNull(),
  fingerprint: text().notNull(),
}, (t) => [index("crm_reactivation_history").on(t.run, t.at, t.id)]);

export const reactivationLinks = sqliteTable("crm_reactivation_links", {
  run: text().primaryKey().notNull().references(() => reactivationRuns.id),
  deal: text().notNull().references(() => crmDeals.id),
  author: text().notNull().references(() => crmMembers.id),
  at: text().notNull(),
}, (t) => [index("crm_reactivation_deal").on(t.deal)]);

export const libraryDrafts = sqliteTable("library_drafts", {
  published: integer().notNull().default(0),
  member: text().notNull().references(() => crmMembers.id),
  brand: text().notNull(),
  id: text().notNull(),
  base: integer().notNull(),
  revision: integer().notNull(),
  data: text().notNull(),
  updated: text().notNull(),
}, t => [primaryKey({columns:[t.member,t.brand,t.id]})]);

export const libraryReading = sqliteTable("library_reading", {
  member: text().notNull().references(() => crmMembers.id),
  brand: text().notNull(),
  id: text().notNull(),
  version: integer().notNull(),
  later: integer().notNull().default(0),
  position: text().notNull().default(""),
  progress: integer().notNull().default(0),
  completed: integer().notNull().default(0),
  checks: text().notNull().default("{}"),
  updated: text().notNull(),
}, t => [
  primaryKey({columns:[t.member,t.brand,t.id,t.version]}),
  index("library_reading_recent").on(t.member,t.brand,t.updated),
]);

export const libraryCollections = sqliteTable("library_collections", {
  id: text().primaryKey().notNull(),
  member: text().notNull().references(() => crmMembers.id),
  brand: text().notNull(),
  title: text().notNull(),
  archived: integer().notNull().default(0),
}, t => [index("library_collection_owner").on(t.member,t.brand,t.archived)]);

export const libraryCollectionEntries = sqliteTable("library_collection_entries", {
  collection: text().notNull().references(() => libraryCollections.id, {onDelete:"cascade"}),
  target: text().notNull(),
}, t => [primaryKey({columns:[t.collection,t.target]})]);

export const carteiraRecords = sqliteTable("carteira_records", {
  kind: text().notNull(),
  id: text().notNull(),
  revision: integer().notNull(),
  company: text().notNull(),
  creator: text().notNull().references(() => crmMembers.id),
  author: text().notNull().references(() => crmMembers.id),
  at: text().notNull(),
  command: text().notNull().unique(),
  fingerprint: text().notNull(),
  data: text().notNull(),
}, (t) => [
  primaryKey({ columns: [t.kind, t.id, t.revision] }),
  index("carteira_records_company").on(t.company, t.kind),
]);

export const carteiraMinuteDecisions = sqliteTable("carteira_minute_decisions", {
  minute: text().notNull(),
  decision: text().notNull(),
  version: integer().notNull(),
}, (t) => [
  primaryKey({ columns: [t.minute, t.decision, t.version] }),
  foreignKey({ columns: [t.decision, t.version], foreignColumns: [carteiraDecisions.id, carteiraDecisions.version] }),
]);

export const carteiraTaskLinks = sqliteTable("carteira_task_links", {
  task: text().primaryKey().references(() => deliveryTasks.id),
  minute: text().notNull(),
  commitment: text().notNull(),
  company: text().notNull().references(() => crmAccounts.company),
  decision: text(),
  project: text().references(() => projects.id),
}, (t) => [uniqueIndex("carteira_task_links_commitment").on(t.minute, t.commitment)]);

export const radarExperimentVersions = sqliteTable("radar_experiment_versions", {
  id: text().notNull(),
  revision: integer().notNull(),
  author: text().notNull(),
  data: text().notNull(),
  created: text().notNull(),
}, (t) => [primaryKey({ columns: [t.id, t.revision] })]);

export const radarMaterialOrigins = sqliteTable("radar_material_origins", {
  material: text().primaryKey().notNull(),
  kind: text().notNull(),
  origin: text().notNull(),
  revision: integer().notNull(),
  author: text().notNull(),
  created: text().notNull(),
}, (t) => [index("radar_material_origin_lookup").on(t.kind, t.origin)]);

export const performanceP12Versions = sqliteTable("performance_p12_versions", {
  company: text().notNull().references(() => crmAccounts.company),
  kind: text().notNull(),
  id: text().notNull(),
  revision: integer().notNull(),
  command: text().notNull().unique(),
  fingerprint: text().notNull(),
  author: text().notNull().references(() => crmMembers.id),
  created: text().notNull(),
  data: text().notNull(),
}, (t) => [
  primaryKey({ columns: [t.company,t.kind,t.id,t.revision] }),
  index("performance_p12_account_history").on(t.company,t.kind,t.created),
]);

export const performancePicoLinks = sqliteTable("performance_pico_links", {
  company: text().notNull().references(() => crmAccounts.company),
  investigation: text().notNull(),
  revision: integer().notNull(),
  decision: text().notNull().unique(),
  version: integer().notNull(),
}, (t) => [
  primaryKey({ columns: [t.company,t.investigation] }),
  foreignKey({ columns:[t.decision,t.version],foreignColumns:[carteiraDecisions.id,carteiraDecisions.version] }),
]);

export const executionPersonalTasks = sqliteTable("execution_personal_tasks", {
  id: text().primaryKey(),
  creator: text().notNull().references(() => crmMembers.id),
  owner: text().notNull().references(() => crmMembers.id),
  title: text().notNull(),
  kind: text().notNull().default("Solicitação"),
  status: text().notNull().default("A fazer"),
  due: text().notNull().default(""),
  estimate: integer(),
  actual: integer(),
  completed: text(),
  revision: integer().notNull().default(1),
}, t => [index("execution_personal_owner_due").on(t.owner,t.due)]);

export const executionRecords = sqliteTable("execution_records", {
  kind: text().notNull(),
  id: text().notNull(),
  revision: integer().notNull(),
  company: text().notNull().default(""),
  project: text().notNull().default(""),
  task: text().notNull().default(""),
  member: text().notNull().default(""),
  period: text().notNull().default(""),
  actor: text().notNull().references(() => crmMembers.id),
  command: text().notNull().unique(),
  fingerprint: text().notNull(),
  created: text().notNull(),
  data: text().notNull(),
}, t => [
  primaryKey({columns:[t.kind,t.id,t.revision]}),
  index("execution_records_kind_period").on(t.kind,t.period),
  index("execution_records_kind_task").on(t.kind,t.task),
]);

export const executionOccurrences = sqliteTable("execution_occurrences", {
  series: text().notNull(),
  day: text().notNull(),
  task: text().notNull().unique(),
}, t => [primaryKey({columns:[t.series,t.day]})]);

export const workspaceSetup = sqliteTable("workspace_setup", {
  member: text().primaryKey().references(() => crmMembers.id),
  document: text().notNull(),
  revision: integer().notNull(),
  command: text().notNull(),
  updated: text().notNull(),
});

export const workspaceAccessEvents = sqliteTable("workspace_access_events", {
  command: text().primaryKey(),
  member: text().notNull().references(() => crmMembers.id),
  scope: text().notNull(),
  target: text().notNull(),
  action: text().notNull(),
  author: text().notNull().references(() => crmMembers.id),
  at: text().notNull(),
}, table => [index("workspace_access_events_history").on(table.at, table.command)]);

export const workspaceModelVersions = sqliteTable("workspace_model_versions", {
  kind: text().notNull(),
  revision: integer().notNull(),
  document: text().notNull(),
  command: text().notNull().unique(),
  author: text().notNull().references(() => crmMembers.id),
  at: text().notNull(),
}, table => [primaryKey({columns:[table.kind,table.revision]})]);
