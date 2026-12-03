// Pure permission checks with no server-only imports, so pages can use them in
// both getServerSideProps and the browser bundle.

export type EditableEvent = { createdBy?: string; hosts?: string[]; hostUserIds?: string[] };

// Admins, the creator and any host can edit an event — and so can always see it,
// even when it's private and they haven't entered the invite code.
export function canEditEvent(event: EditableEvent, session: unknown): boolean {
  const userId = (session as any)?.userId as string | undefined;
  if ((session as any)?.isAdmin) return true;
  if (!userId) return false;
  return (
    event.createdBy === userId ||
    (event.hosts ?? []).includes(userId) ||
    (event.hostUserIds ?? []).includes(userId)
  );
}
