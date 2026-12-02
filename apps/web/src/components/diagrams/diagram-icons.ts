import {
  Activity,
  Bell,
  Database,
  Globe,
  HardDrive,
  Layers,
  MessagesSquare,
  Network,
  Server,
  Smartphone,
  Users,
  Workflow,
  Zap,
  type LucideIcon,
} from "lucide-react";

// Plain module (no "use client"), so the spec lint can resolve icon names the way the renderers do.

/** Lucide fallbacks for icon names that have no drawn glyph. */
export const DIAGRAM_ICONS: Record<string, LucideIcon> = {
  phone: Smartphone,
  "load-balancer": Network,
  chat: MessagesSquare,
  database: Database,
  cache: Zap,
  bell: Bell,
  blob: HardDrive,
  socket: Activity,
  queue: Layers,
  users: Users,
  server: Server,
  globe: Globe,
  workers: Workflow,
};

const LOGO_PREFIX = "logo:";

/**
 * The logo id of a product-logo icon: `icon: "logo:oss/qdrant"` → "oss/qdrant", which is
 * assets/logos/tech/oss/qdrant.svg (the same id <TechIcon> takes). Undefined for glyph and Lucide names.
 */
export function logoId(icon: string | undefined): string | undefined {
  return icon?.startsWith(LOGO_PREFIX) ? icon.slice(LOGO_PREFIX.length) : undefined;
}
