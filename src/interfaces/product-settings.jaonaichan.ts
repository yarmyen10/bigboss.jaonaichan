// Product settings page (theme src/api/product_settings_api.php). Counts = products in any status except trash.

export interface SettingsRound {
  id: number;
  name: string;
  count: number;
  /** the category's link part, URL-encoded as WordPress stores it; shown, never edited or sent */
  slug: string;
  /** plain text, up to 500 characters ("" = none) */
  description: string;
  /** thumbnail (150px) of the category picture; id is the attachment id a save sends back */
  image: { id: number; url: string } | null;
}

/** what a round save sends: name always; description is a string ("" clears it); image is an attachment id or null (remove); a missing key leaves it as it is */
export interface RoundInput {
  name: string;
  description?: string;
  image?: number | null;
}

export interface SettingsTag {
  id: number;
  name: string;
  count: number;
  /** rts… / ready_to_ship…: decides how the bills split, set only by the product type, so no action is offered */
  system: boolean;
}

export interface ProductSettings {
  /** newest number first */
  rounds: SettingsRound[];
  /** the name the add field starts with ("…รอบ 21" → "…รอบ 22") */
  nextRound: string;
  tags: SettingsTag[];
  /** the Ready to ship category the shop uses (null = there is none) */
  ready: { id: number; name: string } | null;
}

/** WordPress's own error body. `data.fields` maps a field (name / into) to its message (422). */
export interface SettingsRefused {
  code: string;
  message: string;
  data?: { status?: number; fields?: Record<string, string> };
}

export interface SettingsOk {
  success: true;
}

/** the answer of any call of this page: the result, or the refusal as WordPress sends it (apiRequest does not throw on 4xx / 5xx) */
export type SettingsResponse<T> = (SettingsOk & { data: T }) | SettingsRefused;

export interface TagMerged {
  moved: number;
  into: SettingsTag;
}
