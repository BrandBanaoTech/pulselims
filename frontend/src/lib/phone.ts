import {
  getCountries,
  getCountryCallingCode,
  parsePhoneNumberFromString,
  type CountryCode,
} from "libphonenumber-js";

export interface PhoneCountryOption {
  country: CountryCode;
  callingCode: string;
  name: string;
  flag: string;
}

const countryNames = new Intl.DisplayNames(["en"], { type: "region" });

function countryFlag(country: CountryCode): string {
  return Array.from(country.toUpperCase())
    .map((letter) => String.fromCodePoint(letter.charCodeAt(0) + 127397))
    .join("");
}

export const phoneCountryOptions: PhoneCountryOption[] = getCountries()
  .map((country) => ({
    country,
    callingCode: `+${getCountryCallingCode(country)}`,
    name: countryNames.of(country) || country,
    flag: countryFlag(country),
  }))
  .sort((left, right) => left.name.localeCompare(right.name));

export const defaultPhoneCountry =
  phoneCountryOptions.find((option) => option.country === "IN") ??
  phoneCountryOptions[0];

export function getPhoneCountry(countryName: string): PhoneCountryOption | undefined {
  const aliases: Record<string, CountryCode> = {
    UAE: "AE",
  };
  const countryCode = aliases[countryName];
  return phoneCountryOptions.find(
    (option) =>
      option.country === countryCode ||
      option.name.toLowerCase() === countryName.toLowerCase(),
  );
}

export function parseNationalPhoneNumber(
  value: string,
  country: CountryCode,
): string | null {
  const phoneNumber = parsePhoneNumberFromString(value, country);
  return phoneNumber?.isValid() ? phoneNumber.number : null;
}

export function parseInternationalPhoneNumber(value: string) {
  return parsePhoneNumberFromString(value);
}

export function splitInternationalPhoneNumber(value: string): {
  country: PhoneCountryOption;
  nationalNumber: string;
} {
  const parsed = parseInternationalPhoneNumber(value);
  const byRegion = parsed?.country
    ? phoneCountryOptions.find((option) => option.country === parsed.country)
    : undefined;
  const byCallingCode = phoneCountryOptions
    .filter((option) => value.startsWith(option.callingCode))
    .sort((left, right) => right.callingCode.length - left.callingCode.length)[0];
  const country = byRegion ?? byCallingCode ?? defaultPhoneCountry;
  const nationalNumber =
    parsed?.nationalNumber ??
    value.replace(country.callingCode, "").replace(/\D/g, "");
  return { country, nationalNumber };
}
