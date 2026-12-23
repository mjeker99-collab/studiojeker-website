import { z } from "zod";

const text = (max: number) => z.string().trim().max(max).default("");
/** Angaben zur Firma und zur Person, die in Mails als Absender erscheint. */
export const companyProfileSchema = z
  .object({
    senderName: text(100),
    senderEmail: z.union([z.literal(""), z.string().trim().toLowerCase().email().max(254)]).default(""),
    phone: text(40),
    street: text(120),
    place: text(120),
    website: text(200),
    claim: text(200),
  })
  .strict();
export type CompanyProfile = z.infer<typeof companyProfileSchema>;
export const emptyProfile: CompanyProfile = companyProfileSchema.parse({});
