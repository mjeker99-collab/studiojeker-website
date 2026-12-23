import type { SchemaTypeDefinition } from "sanity";
import { abo } from "./abo";
import { about } from "./about";
import { ai } from "./ai";
import { aiContent } from "./aiContent";
import { client } from "./client";
import { contact } from "./contact";
import { globalSettings } from "./globalSettings";
import { homepage } from "./homepage";
import { kmuVideos } from "./kmuVideos";
import { project } from "./project";
import { service } from "./service";
import { teamMember } from "./teamMember";
import { work } from "./work";
import {
  ctaField,
  editorialColor,
  homepageBenefitItem,
  homepageServiceItem,
  localizedString,
  localizedText,
  mediaField,
  serviceMediaSection,
  workCategory,
  workMediaField,
  workProjectItem,
} from "./shared";

/**
 * Studiojeker editorial schema registry.
 * Homepage, About, Contact, Content Abo and KI/AI are wired to Next.js for DE and EN.
 */
export const schemaTypes: SchemaTypeDefinition[] = [
  localizedString,
  localizedText,
  editorialColor,
  mediaField,
  workMediaField,
  workProjectItem,
  workCategory,
  serviceMediaSection,
  ctaField,
  homepageBenefitItem,
  homepageServiceItem,
  homepage,
  about,
  abo,
  kmuVideos,
  aiContent,
  ai,
  contact,
  work,
  service,
  project,
  teamMember,
  client,
  globalSettings,
];
