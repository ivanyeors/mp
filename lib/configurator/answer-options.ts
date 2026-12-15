export type SingleSelectOption = { value: string; label: string };

export const GENDER_OPTIONS: SingleSelectOption[] = [
  { value: "female", label: "Female" },
  { value: "male", label: "Male" },
];

export const AGE_GROUP_OPTIONS: SingleSelectOption[] = [
  { value: "under-18", label: "Under 18" },
  { value: "18-24", label: "18–24" },
  { value: "25-34", label: "25–34" },
  { value: "35-44", label: "35–44" },
  { value: "45-54", label: "45–54" },
  { value: "55-64", label: "55–64" },
  { value: "65-plus", label: "65 above" },
];

export const BLOOD_PRESSURE_OPTIONS: SingleSelectOption[] = [
  { value: "normal", label: "Normal" },
  { value: "low-blood", label: "Low Blood" },
  { value: "high-blood", label: "High Blood" },
  { value: "unsure", label: "Unsure" },
];

export const BED_FIRMNESS_OPTIONS: SingleSelectOption[] = [
  { value: "soft", label: "Soft" },
  { value: "medium-soft", label: "Medium Soft" },
  { value: "firm", label: "Firm" },
];

export const SLEEP_POSITION_OPTIONS: SingleSelectOption[] = [
  { value: "side-and-back", label: "Side & Back sleeper" },
  { value: "side", label: "Side Sleeper" },
  { value: "back", label: "Back Sleeper" },
  { value: "stomach", label: "Stomach Sleeper" },
];
