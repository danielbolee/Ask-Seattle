import {
  Bus,
  Construction,
  Footprints,
  LightbulbOff,
  MessageCircleExclamationPoint,
  TrafficCone,
  ZapOff,
  type LucideIcon,
} from "lucide-react";
import type { Category } from "@/lib/report";

/** One Lucide icon per category, shown in map pins and filter chips. */
export const CATEGORY_ICON: Record<Category, LucideIcon> = {
  pothole: TrafficCone,
  sidewalk: Footprints,
  road_closure: Construction,
  transit: Bus,
  outage: ZapOff,
  streetlight: LightbulbOff,
  other: MessageCircleExclamationPoint,
};
