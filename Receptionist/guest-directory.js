(function (global) {
  "use strict";

  const FALLBACK_COUNTRIES = [
    { code: "PH", name: "Philippines", callingCode: "+63", nationality: "Filipino" },
    { code: "US", name: "United States", callingCode: "+1", nationality: "American" },
    { code: "GB", name: "United Kingdom", callingCode: "+44", nationality: "British" },
    { code: "JP", name: "Japan", callingCode: "+81", nationality: "Japanese" },
    { code: "AU", name: "Australia", callingCode: "+61", nationality: "Australian" },
    { code: "CA", name: "Canada", callingCode: "+1", nationality: "Canadian" },
    { code: "CN", name: "China", callingCode: "+86", nationality: "Chinese" },
    { code: "SG", name: "Singapore", callingCode: "+65", nationality: "Singaporean" },
    { code: "KR", name: "South Korea", callingCode: "+82", nationality: "South Korean" },
    { code: "IN", name: "India", callingCode: "+91", nationality: "Indian" },
    { code: "ID", name: "Indonesia", callingCode: "+62", nationality: "Indonesian" },
    { code: "MY", name: "Malaysia", callingCode: "+60", nationality: "Malaysian" },
    { code: "TH", name: "Thailand", callingCode: "+66", nationality: "Thai" },
    { code: "VN", name: "Vietnam", callingCode: "+84", nationality: "Vietnamese" },
    { code: "NZ", name: "New Zealand", callingCode: "+64", nationality: "New Zealander" },
    { code: "FR", name: "France", callingCode: "+33", nationality: "French" },
    { code: "DE", name: "Germany", callingCode: "+49", nationality: "German" },
    { code: "IT", name: "Italy", callingCode: "+39", nationality: "Italian" },
    { code: "ES", name: "Spain", callingCode: "+34", nationality: "Spanish" },
    { code: "BR", name: "Brazil", callingCode: "+55", nationality: "Brazilian" },
    { code: "MX", name: "Mexico", callingCode: "+52", nationality: "Mexican" },
    { code: "AE", name: "United Arab Emirates", callingCode: "+971", nationality: "Emirati" },
    { code: "SA", name: "Saudi Arabia", callingCode: "+966", nationality: "Saudi" },
    { code: "ZA", name: "South Africa", callingCode: "+27", nationality: "South African" },
    { code: "RU", name: "Russia", callingCode: "+7", nationality: "Russian" },
    { code: "IE", name: "Ireland", callingCode: "+353", nationality: "Irish" },
    { code: "CH", name: "Switzerland", callingCode: "+41", nationality: "Swiss" },
    { code: "NL", name: "Netherlands", callingCode: "+31", nationality: "Dutch" },
    { code: "TR", name: "Türkiye", callingCode: "+90", nationality: "Turkish" },
    { code: "TW", name: "Taiwan", callingCode: "+886", nationality: "Taiwanese" },
  ];

  const FALLBACK_NATIONALITIES = FALLBACK_COUNTRIES
    .map((country) => country.nationality)
    .sort((a, b) => a.localeCompare(b));

  async function getJSON(path) {
    if (!global.HMSApi?.enabled()) throw new Error("Reference API is disabled.");
    return global.HMSApi.request(path);
  }

  async function countries() {
    try {
      const result = await getJSON("/reference/countries");
      if (Array.isArray(result.countries) && result.countries.length) return result.countries;
    } catch (error) {
      if (global.HMSApi?.enabled()) console.warn("Using the bundled country directory.", error);
    }
    return FALLBACK_COUNTRIES;
  }

  async function nationalities() {
    try {
      const result = await getJSON("/reference/nationalities");
      if (Array.isArray(result.nationalities) && result.nationalities.length) {
        return result.nationalities;
      }
    } catch (error) {
      if (global.HMSApi?.enabled()) console.warn("Using the bundled nationality directory.", error);
    }
    return FALLBACK_NATIONALITIES;
  }

  async function regions(countryCode) {
    if (countryCode === "PH") {
      const areas = global.OakhavenPhilippineLocations?.areas;
      if (!Array.isArray(areas)) throw new Error("Philippine PSGC location data is not loaded.");
      return areas.map(({ id, name }) => ({ id, name }));
    }
    try {
      const result = await getJSON(`/reference/countries/${encodeURIComponent(countryCode)}/regions`);
      return Array.isArray(result.regions) ? result.regions : [];
    } catch (error) {
      if (global.HMSApi?.enabled()) console.warn("Could not load regions.", error);
      return [];
    }
  }

  async function cities(regionId) {
    if (String(regionId).startsWith("PH-")) {
      const area = global.OakhavenPhilippineLocations?.areas?.find((item) => item.id === regionId);
      if (!area) throw new Error("The selected PSGC area is not available.");
      return area.cities;
    }
    try {
      const result = await getJSON(`/reference/regions/${encodeURIComponent(regionId)}/cities`);
      return Array.isArray(result.cities) ? result.cities : [];
    } catch (error) {
      if (global.HMSApi?.enabled()) console.warn("Could not load cities.", error);
      return [];
    }
  }

  async function postalCodes(cityId) {
    try {
      const result = await getJSON(`/reference/cities/${encodeURIComponent(cityId)}/postal-codes`);
      return Array.isArray(result.postalCodes) ? result.postalCodes : [];
    } catch (error) {
      if (global.HMSApi?.enabled()) console.warn("Could not load postal codes.", error);
      return [];
    }
  }

  global.OakhavenGuestDirectory = Object.freeze({
    countries,
    nationalities,
    regions,
    cities,
    postalCodes,
  });
})(typeof window !== "undefined" ? window : globalThis);
