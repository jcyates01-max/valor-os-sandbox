import { createServerFn } from "@tanstack/react-start";

export type AddressSuggestion = {
  formatted: string;
  address_line1: string;
  city: string;
  state: string;
  postal_code: string;
};

type GeoapifyProps = {
  formatted?: string;
  address_line1?: string;
  housenumber?: string;
  street?: string;
  city?: string;
  state?: string;
  state_code?: string;
  postcode?: string;
};

export const addressAutocomplete = createServerFn({ method: "POST" })
  .inputValidator((input: { text: string }) => {
    const text = typeof input?.text === "string" ? input.text : "";
    return { text };
  })
  .handler(async ({ data }): Promise<AddressSuggestion[]> => {
    const text = data.text.trim();
    if (text.length < 3) return [];
    const apiKey = process.env.GEOAPIFY_API_KEY;
    console.log("[addressAutocomplete] GEOAPIFY_API_KEY defined:", Boolean(apiKey));
    if (!apiKey) return [];

    const url =
      `https://api.geoapify.com/v1/geocode/autocomplete` +
      `?text=${encodeURIComponent(text)}` +
      `&filter=countrycode:us&format=json&limit=6&apiKey=${apiKey}`;

    try {
      const res = await fetch(url);
      if (!res.ok) return [];
      const body = (await res.json()) as { results?: GeoapifyProps[] };
      const results = body.results ?? [];
      return results.map((r) => {
        const line1 =
          r.address_line1 ??
          [r.housenumber, r.street].filter(Boolean).join(" ").trim();
        return {
          formatted: r.formatted ?? line1,
          address_line1: line1,
          city: r.city ?? "",
          state: r.state_code ?? r.state ?? "",
          postal_code: r.postcode ?? "",
        };
      });
    } catch {
      return [];
    }
  });
