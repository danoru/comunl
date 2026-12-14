import { z } from "zod";

export const ItemTypeSchema = z.enum([
  "main",
  "side",
  "snack",
  "dessert",
  "drink",
  "supply",
  "host-rec",
]);

export type ItemType = z.infer<typeof ItemTypeSchema>;

export const LEGACY_ITEM_TYPE_MAP: Record<string, ItemType> = {
  "main-dish": "main",
  "side-dish": "side",
  snack: "snack",
  dessert: "dessert",
  drink: "drink",
  supply: "supply",
  supplies: "supply",
  recommendation: "host-rec",
};

// Optional text that also accepts null. Older items were stored with null in
// these fields (an `undefined` written to MongoDB becomes null), and a plain
// optional string would reject them — dropping the item from every list.
function optionalText(max = 500) {
  return z
    .string()
    .max(max)
    .nullish()
    .transform((value) => value ?? undefined)
    .optional();
}

export const ItemSchema = z.object({
  tenantId: z.string(),
  eventId: z.string(),
  itemType: ItemTypeSchema,
  item: z.string().trim().min(1, "Item name is required").max(120),
  // Attribution — one or both may be set
  userId: optionalText(), // set if signed-in user added the item
  guestName: optionalText(100), // display name — from profile or RSVP name
  submittedBy: optionalText(), // legacy field — kept for old data
  // Lets a not-signed-in guest edit or remove what they added (see
  // src/lib/guestToken.ts). Never sent to clients.
  editToken: optionalText(),
});

export const CreateItemSchema = ItemSchema.omit({ tenantId: true, eventId: true, editToken: true });

export type Item = z.infer<typeof ItemSchema>;
export type CreateItem = z.infer<typeof CreateItemSchema>;

export const SerializedItemSchema = ItemSchema.omit({ editToken: true }).extend({
  _id: z.string(),
});
export type SerializedItem = z.infer<typeof SerializedItemSchema>;

export function serializeItem(doc: Item & { _id: { toString(): string } }): SerializedItem {
  // Drop the secret token, and any unset optional field: getServerSideProps
  // props must be JSON, which has no `undefined`.
  const { editToken: _secret, ...rest } = doc;
  void _secret;
  const defined = Object.fromEntries(
    Object.entries(rest).filter(([, value]) => value !== undefined)
  );
  return { ...(defined as typeof rest), _id: doc._id.toString() };
}

// Resolve the display name for an item — used in UI
export function resolveItemAttribution(item: SerializedItem): string | null {
  if (item.guestName) return item.guestName;
  if (item.submittedBy) return item.submittedBy;
  return null;
}
