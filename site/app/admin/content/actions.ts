"use server";

import { revalidatePath } from "next/cache";
import { randomUUID } from "crypto";
import { repo } from "@/lib/db";
import type { Quote } from "@/lib/db";
import type { MediaSlide } from "@/lib/db/store";
import type { Guide, Project } from "@/lib/types";
import { MAX_IMAGE_BYTES, saveImage } from "@/lib/uploads";
import { requireAdmin } from "@/lib/admin-guard";
import { formNumber } from "@/lib/form-values";

/** Site content: hero/section media, guides, projects, clients, testimonials. Every action checks the session first. */

async function saveUpload(file: File, prefix: string): Promise<string | null> {
  if (file.size === 0 || file.size > MAX_IMAGE_BYTES) return null;
  return saveImage(Buffer.from(await file.arrayBuffer()), prefix);
}

export async function addHeroSlideAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const media = await repo.getMedia();
  const labelHe = String(formData.get("labelHe") ?? "").trim();
  const videoUrl = String(formData.get("videoUrl") ?? "").trim();
  const file = formData.get("image");

  let slide: MediaSlide | null = null;
  if (videoUrl) {
    slide = { id: randomUUID(), kind: "video", url: videoUrl, labelHe };
  } else if (file instanceof File && file.size > 0) {
    const url = await saveUpload(file, "hero");
    if (url) slide = { id: randomUUID(), kind: "image", url, labelHe };
  }
  if (!slide) return;

  media.heroSlides.push(slide);
  await repo.saveMedia(media);
  revalidatePath("/", "layout");
}

export async function removeHeroSlideAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const media = await repo.getMedia();
  media.heroSlides = media.heroSlides.filter((s) => s.id !== id);
  await repo.saveMedia(media);
  revalidatePath("/", "layout");
}

const SEASON_KEYS = ["winter", "spring", "summer", "autumn"] as const;

export async function setSectionImageAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const section = String(formData.get("section") ?? "");
  const media = await repo.getMedia();

  const seasonKey = SEASON_KEYS.find((k) => section === `season_${k}`);
  const isBand = section === "aerialImage" || section === "transplantImage";
  if (!seasonKey && !isBand) return;

  const file = formData.get("image");
  let value: string | null = "";
  if (formData.get("clear") !== "1") {
    value = file instanceof File ? await saveUpload(file, section) : null;
    if (value === null) return;
  }

  if (seasonKey) media.seasonImages[seasonKey] = value;
  else if (isBand) media[section as "aerialImage" | "transplantImage"] = value;

  await repo.saveMedia(media);
  revalidatePath("/", "layout");
}

export async function uploadProjectPhotoAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const slug = String(formData.get("slug") ?? "");
  const projects = await repo.getProjects();
  const project = projects.find((p) => p.slug === slug);
  const file = formData.get("photo");
  if (!project || !(file instanceof File)) return;
  const url = await saveUpload(file, `project-${slug}`);
  if (!url) return;
  project.imageUrl = url;
  await repo.upsertProject(project);
  revalidatePath("/", "layout");
}

export async function saveGuideAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const slug = String(formData.get("slug") ?? "").trim();
  const titleHe = String(formData.get("titleHe") ?? "").trim();
  if (!slug || !titleHe) return;
  const guide: Guide = {
    slug,
    titleHe,
    categoryHe: String(formData.get("categoryHe") ?? "").trim(),
    minutes: formNumber(formData, "minutes", 5),
    excerptHe: String(formData.get("excerptHe") ?? "").trim(),
    bodyMd: String(formData.get("bodyMd") ?? ""),
    published: formData.get("published") === "on",
  };
  await repo.upsertGuide(guide);
  revalidatePath("/", "layout");
}

export async function deleteGuideAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const slug = String(formData.get("slug") ?? "");
  if (slug) {
    await repo.deleteGuide(slug);
    revalidatePath("/", "layout");
  }
}

export async function saveProjectAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const slug = String(formData.get("slug") ?? "").trim();
  const titleHe = String(formData.get("titleHe") ?? "").trim();
  if (!slug || !titleHe) return;
  const existing = (await repo.getProjects()).find((p) => p.slug === slug);
  const project: Project = {
    slug,
    titleHe,
    imageUrl: existing?.imageUrl,
    cityHe: String(formData.get("cityHe") ?? "").trim(),
    mapX: formNumber(formData, "mapX", 100),
    mapY: formNumber(formData, "mapY", 200),
    year: formNumber(formData, "year", new Date().getFullYear()),
    storyHe: String(formData.get("storyHe") ?? "").trim(),
    metaHe: String(formData.get("metaHe") ?? "").trim(),
    published: formData.get("published") === "on",
  };
  await repo.upsertProject(project);
  revalidatePath("/", "layout");
}

export async function deleteProjectAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const slug = String(formData.get("slug") ?? "");
  if (slug) {
    await repo.deleteProject(slug);
    revalidatePath("/", "layout");
  }
}

export async function addClientAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const nameHe = String(formData.get("nameHe") ?? "").trim().slice(0, 80);
  const file = formData.get("logo");
  let logoUrl = "";
  if (file instanceof File && file.size > 0) {
    logoUrl = (await saveUpload(file, "client")) ?? "";
  }
  if (!nameHe && !logoUrl) return; // a client needs a name, a logo, or both
  const clients = await repo.getClients();
  await repo.saveClients([
    ...clients,
    { id: randomUUID(), nameHe, logoUrl },
  ]);
  revalidatePath("/", "layout");
}

export async function deleteClientAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const clients = await repo.getClients();
  await repo.saveClients(clients.filter((c) => c.id !== id));
  revalidatePath("/", "layout");
}

export async function saveQuoteAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "") || randomUUID();
  const textHe = String(formData.get("textHe") ?? "").trim().slice(0, 600);
  const citeHe = String(formData.get("citeHe") ?? "").trim().slice(0, 120);
  if (!textHe) return;
  const quotes = await repo.getQuotes();
  const next: Quote = {
    id,
    textHe,
    citeHe,
    published: formData.get("published") === "on",
  };
  const i = quotes.findIndex((q) => q.id === id);
  if (i >= 0) quotes[i] = next;
  else quotes.push(next);
  await repo.saveQuotes(quotes);
  revalidatePath("/", "layout");
}

export async function deleteQuoteAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  await repo.saveQuotes((await repo.getQuotes()).filter((q) => q.id !== id));
  revalidatePath("/", "layout");
}
