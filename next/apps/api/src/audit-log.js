export async function writeAuditEvent(db, {
  actorUserId,
  eventType,
  entityType,
  entityId,
  metadata = {}
}) {
  if (!actorUserId || !eventType || !entityType || !entityId) {
    throw new Error("Dati minimi evento audit mancanti");
  }
  const safeMetadata = metadata && typeof metadata === "object" && !Array.isArray(metadata)
    ? metadata
    : {};
  await db.query(
    `INSERT INTO audit_events
       (actor_user_id, event_type, entity_type, entity_id, metadata)
     VALUES ($1, $2, $3, $4, $5::jsonb)`,
    [actorUserId, eventType, entityType, entityId, JSON.stringify(safeMetadata)]
  );
}
