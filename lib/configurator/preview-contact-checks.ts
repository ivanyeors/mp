import { isValidPhone } from "@/lib/appointments/phone";
import { OTHER_DISCOVERY_SOURCE_ID } from "@/lib/discovery-source/types";
import { OTHER_TEXT_MIN_LENGTH } from "@/lib/discovery-source/validate";
import { isNonEmptyString, type FieldCheck } from "@/lib/configurator/step-validation";

export type PreviewContactValues = {
  email: string;
  phone: string;
  discoverySource: string;
  discoverySourceOther: string;
  notes: string;
  code: string;
  marketingEmail: boolean;
};

export function previewContactFieldChecks(
  values: Omit<PreviewContactValues, "marketingEmail">,
): FieldCheck[] {
  const otherSelected = values.discoverySource === OTHER_DISCOVERY_SOURCE_ID;
  const otherText = values.discoverySourceOther.trim();
  return [
    {
      key: "email",
      touched: isNonEmptyString(values.email),
      valid: isNonEmptyString(values.email) && values.email.includes("@"),
      message: "Email is required",
    },
    {
      key: "phone",
      touched: isNonEmptyString(values.phone),
      valid: isValidPhone(values.phone),
      message: "Enter a valid mobile number",
    },
    {
      key: "discoverySource",
      touched: isNonEmptyString(values.discoverySource),
      valid: isNonEmptyString(values.discoverySource),
      message: "Select how you heard about us",
    },
    {
      key: "discoverySourceOther",
      touched: otherSelected ? isNonEmptyString(values.discoverySourceOther) : true,
      valid: otherSelected ? otherText.length >= OTHER_TEXT_MIN_LENGTH : true,
      message: "Please tell us how you found us",
    },
  ];
}
