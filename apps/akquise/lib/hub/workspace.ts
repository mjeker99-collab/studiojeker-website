export const contentWorkspaces = [
  "SOCIAL_POST",
  "CONTENT_DRAFT",
  "GPT_DIALOG",
] as const;

export type ContentWorkspace = (typeof contentWorkspaces)[number];

export const workspaceLabels: Record<ContentWorkspace, string> = {
  SOCIAL_POST: "Social Post",
  CONTENT_DRAFT: "Content-Entwurf",
  GPT_DIALOG: "Claude-Dialog",
};

/** Social Media publishing list: only real posts, never Claude dialogs or studio drafts. */
export function isSocialPublishingPost(content: {
  kind: string;
  workspace?: string | null;
}): boolean {
  return (
    content.kind === "SOCIAL" &&
    (content.workspace || "SOCIAL_POST") === "SOCIAL_POST"
  );
}

/**
 * Claude dialog stubs and Content Studio drafts managed in «Zur Übernahme».
 * Never includes Social publishing posts.
 */
export function isManagedDialog(content: {
  kind: string;
  workspace?: string | null;
}): boolean {
  const workspace = content.workspace || "SOCIAL_POST";
  return (
    content.kind === "SOCIAL" &&
    (workspace === "CONTENT_DRAFT" || workspace === "GPT_DIALOG")
  );
}

/** Content that can be promoted into the Social Media publishing workspace. */
export function canPromoteToSocial(content: {
  kind: string;
  workspace?: string | null;
  archivedAt?: Date | string | null;
}): boolean {
  if (content.archivedAt) return false;
  return isManagedDialog(content);
}

/**
 * Classify a studio briefing for new series creation.
 * Conversation stubs from Claude entry points use the shared placeholders.
 */
export function workspaceForBriefing(brief: {
  goal: string;
  audience: string;
  workspace?: ContentWorkspace;
}): ContentWorkspace {
  if (brief.workspace) return brief.workspace;
  if (
    brief.goal === "Im Gespräch klären" &&
    brief.audience === "Im Gespräch klären"
  )
    return "GPT_DIALOG";
  return "CONTENT_DRAFT";
}
