export type Article = { title: string; summary: string; source: string; url: string; sourceDate: string };
export type NewsItem = Article & { id: string; groupId: string; firstSeen: string; lastSeen: string; relevance: number; reason: string };
export type NewsTrigger = "manual" | "scheduled" | "unknown";
export type NewsSource = { name: string; ok: boolean; amount: number; checkedAt?: string; error?: string };
export type NewsRun = { started: string; finished: string; trigger: NewsTrigger; sources: NewsSource[]; attempted: string[] };
export type NewsPage = { groups: { id: string; items: NewsItem[] }[]; history: NewsRun[]; next: boolean; fetchedAt: string };
