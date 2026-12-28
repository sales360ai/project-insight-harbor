import { z } from "zod";
import { navGroups } from "./command-model";
export const navigationKeys = navGroups.flatMap(([, items]) => items.map(([key]) => key));
export const navigationSchema = z
  .object({
    order: z
      .array(
        z.string().refine((k) => navigationKeys.includes(k as (typeof navigationKeys)[number])),
      )
      .max(navigationKeys.length),
    labels: z.record(z.string(), z.string().trim().min(1).max(48)),
    logo: z
      .string()
      .max(180000)
      .refine(
        (v) => !v || /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v),
        "Choose a PNG, JPEG or WebP logo.",
      ),
    photo: z
      .string()
      .max(180000)
      .refine(
        (v) => !v || /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v),
        "Choose a PNG, JPEG or WebP photo.",
      )
      .default(""),
    title: z.string().trim().max(60).default(""),
  })
  .refine((v) => new Set(v.order).size === v.order.length, "Page order contains duplicates.")
  .refine(
    (v) =>
      Object.keys(v.labels).every((k) =>
        navigationKeys.includes(k as (typeof navigationKeys)[number]),
      ),
    "Unknown page label.",
  );
export type NavigationLayout = z.infer<typeof navigationSchema>;
export const defaultNavigation: NavigationLayout = {
  order: [],
  labels: {},
  logo: "",
  photo: "",
  title: "",
};
export function movePage(order: string[], key: string, offset: number) {
  const next = [...order];
  const index = next.indexOf(key);
  const destination = index + offset;
  if (index < 0 || destination < 0 || destination >= next.length) return next;
  const target = next[destination];
  if (!target) return next;
  next[index] = target;
  next[destination] = key;
  return next;
}
export function orderedPages<T extends readonly [string, string, string]>(
  items: readonly T[],
  order: string[],
): T[] {
  return [...items].sort((a, b) => {
    const rank = (key: string) => {
      const i = order.indexOf(key);
      return i < 0 ? order.length + items.findIndex((item) => item[0] === key) : i;
    };
    return rank(a[0]) - rank(b[0]);
  });
}
