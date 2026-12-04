import { z } from "zod";

// Like schema.partial(), but strips .default()s first. Zod v4 applies defaults
// even to optional fields, so a plain .partial() fills every omitted field with
// its default — a PATCH that only sends { title } would also reset isPrivate,
// inviteCode, dateStatus and so on. Omitted fields here stay omitted.
export function partialUpdate<T extends z.ZodRawShape>(schema: z.ZodObject<T>) {
  const shape = Object.fromEntries(
    Object.entries(schema.shape).map(([key, field]) => [key, stripDefault(field as z.ZodType)])
  ) as unknown as T;
  return z.object(shape).partial();
}

function stripDefault(field: z.ZodType): z.ZodType {
  if (field instanceof z.ZodDefault) return stripDefault(field.unwrap() as z.ZodType);
  if (field instanceof z.ZodOptional) return stripDefault(field.unwrap() as z.ZodType).optional();
  return field;
}
