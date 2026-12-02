// Mirrors backend/app/schemas.py.

export type Role = "creator" | "admin" | "viewer";
export type Plan = "free" | "premium";

export type User = { id: string; email: string; name: string | null };

export type Album = {
  id: string;
  name: string;
  plan: Plan;
  queue_enabled: boolean;
  storage_limit_bytes: number;
  storage_used_bytes: number;
  ad_free: boolean;
  paid_until: string | null;
  created_at: string;
  expires_at: string; // free: 7 days after creation; premium: end of the paid period
  role: Role;
  member_count: number;
  photo_count: number;
  pending_count: number;
  cover_url: string | null;
  preview_urls: string[]; // up to 3 newest photos for a collage, or just the chosen cover
  cover_kind: "auto" | "photo" | "image"; // newest photos / a chosen photo / an uploaded image
  cover_photo_id: string | null;
};

export type Folder = { id: string; parent_id: string | null; name: string; depth: number };

export type Photo = {
  id: string;
  folder_id: string | null;
  uploader_id: string | null;
  status: "uploading" | "pending" | "approved";
  content_type: string;
  size_bytes: number;
  width: number;
  height: number;
  title: string;
  description: string;
  tags: string[];
  taken_at: string | null;
  created_at: string;
  updated_at: string;
  url: string | null;
  thumb_url?: string | null; // small copy for the grid (online photos uploaded since thumbnails existed)
};

export type PhotoPage = { items: Photo[]; total: number };
export type TagCount = { name: string; count: number };
export type SortKey = "taken" | "uploaded" | "title" | "edited";

export const SORT_LABELS: Record<SortKey, string> = {
  taken: "Date taken",
  uploaded: "Date uploaded",
  title: "Title A–Z",
  edited: "Recently edited",
};

export type Member = { user: User; role: Role; joined_at: string };

export type Invite = {
  id: string;
  token: string;
  url: string; // shown as a QR code
  role: "admin" | "viewer";
  has_password: boolean;
  expires_at: string | null;
  max_uses: number | null;
  uses: number;
  revoked: boolean;
};

export type InvitePreview = { album_name: string; plan: Plan; role: "admin" | "viewer"; needs_password: boolean };

/** GET /plans: what the create/upgrade screens can offer. */
export type Plans = {
  premium_available: boolean; // false on a deployed server until payments exist (unless switched on)
  storage_steps_gb: number[];
  premium_period_days: number;
  free_album_limit_bytes: number;
  free_album_max_members: number;
  free_album_lifetime_days: number;
};
