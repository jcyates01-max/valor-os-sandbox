import { createFileRoute } from "@tanstack/react-router";
import process from "node:process";

type AddressSuggestion = {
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

export const Route = createFileRoute("/api/address-autocomplete")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const requestUrl = new URL(request.url);
        const text = requestUrl.searchParams.get("text")?.trim() ?? "";

        if (text.length < 3) return Response.json([] satisfies AddressSuggestion[]);

        const envKeys = Object.keys(process.env ?? {});
        console.log(
          `[api/address-autocomplete] envKeys count=${envKeys.length}; has GEOAPIFY=${envKeys.includes("GEOAPIFY_API_KEY")}; sample=${envKeys.slice(0, 15).join(",")}`,
        );
        const apiKey = process.env.GEOAPIFY_API_KEY;
        console.log(`[api/address-autocomplete] GEOAPIFY_API_KEY defined: ${Boolean(apiKey)}`);
        if (!apiKey) return Response.json([] satisfies AddressSuggestion[]);

        const geoapifyUrl = new URL("https://api.geoapify.com/v1/geocode/autocomplete");
        geoapifyUrl.searchParams.set("text", text);
        geoapifyUrl.searchParams.set("filter", "countrycode:us");
        geoapifyUrl.searchParams.set("format", "json");
        geoapifyUrl.searchParams.set("limit", "6");
        geoapifyUrl.searchParams.set("apiKey", apiKey);

        try {
          const response = await fetch(geoapifyUrl);
          if (!response.ok) return Response.json([] satisfies AddressSuggestion[]);
          const body = (await response.json()) as { results?: GeoapifyProps[] };
          const suggestions = (body.results ?? []).map((result) => {
            const addressLine1 =
              [result.housenumber, result.street].filter(Boolean).join(" ").trim() ||
              result.address_line1 ||
              "";

            return {
              formatted: result.formatted ?? addressLine1,
              address_line1: addressLine1,
              city: result.city ?? "",
              state: result.state_code ?? result.state ?? "",
              postal_code: result.postcode ?? "",
            } satisfies AddressSuggestion;
          });

          return Response.json(suggestions);
        } catch {
          return Response.json([] satisfies AddressSuggestion[]);
        }
      },
    },
  },
});