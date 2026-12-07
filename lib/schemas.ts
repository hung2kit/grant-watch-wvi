import { z } from "zod";

const trimmed = (max: number) => z.string().trim().max(max);

export const httpsUrl = z
  .string()
  .trim()
  .min(1, "Enter the address of the page.")
  .refine((v) => {
    try {
      const u = new URL(v);
      return u.protocol === "https:" && !!u.hostname && u.hostname.includes(".");
    } catch {
      return false;
    }
  }, "Use a full address starting with https://, for example https://donor.org/grants.");

export const sourceCreate = z
  .object({
    name: trimmed(200).min(1, "Give the website a name."),
    url: httpsUrl,
    note: trimmed(1000).nullish(),
    active: z.boolean().optional(),
  })
  .strict();

export const sourceUpdate = sourceCreate.partial().strict();

export const recipientCreate = z
  .object({
    email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.")),
    name: trimmed(200).nullish(),
    active: z.boolean().optional(),
  })
  .strict();

export const recipientUpdate = recipientCreate.partial().strict();

export function sourceDomain(url: string): string {
  return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
}

export function normaliseUrl(url: string): string {
  const u = new URL(url.trim());
  u.hash = "";
  return u.toString();
}
