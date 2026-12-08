export const reviewSections = ["inbox","overdue","priorities"] as const;
export type ReviewSection = typeof reviewSections[number];
