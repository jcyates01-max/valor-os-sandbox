import { supabase } from "@/integrations/supabase/client";
import { calculateTakeoff, STONE_CORNER_COVERAGE_SF, type JobInput } from "@/lib/takeoff";
import {
  priceLineItems,
  priceStone,
  priceTile,
  priceBacksplash,
  priceSchluter,
  priceCabinetry,
  priceCountertop,
  priceTrades,
  priceAppliances,
  priceLabor,
  priceStandardItems,
  type PricedLine,
  type TradeAllowanceInputs,
} from "@/lib/pricing";
import { DEFAULT_JOB_TYPE, getJobPath, type JobType } from "@/lib/job-type";

const CLEAN_CORE_NAMES = [
  "Aluminum 2x2 stick",
  "Aluminum 2x3 stick",
  "Durock backer sheet",
  "Schluter strip",
];

/**
 * Recompute all computed line_items for `jobId` from the current job/child
 * inputs. Manual (line_source="manual") rows are left untouched; overridden
 * rows keep their canonical values and only refresh computed_* columns.
 *
 * Pure refactor of the Review screen's compute() body — identical inputs
 * produce identical line_items writes.
 */
export async function recomputeLines(jobId: string): Promise<void> {
  const { data: job, error: jErr } = await supabase
    .from("jobs")
    .select(
      "id, estimate_id, takeoff_name, finish_stone, finish_normal_tile, finish_large_format_tile, tile_waste_pct, lf_grout_width_in, lf_tile_width_in, lf_tile_height_in, lf_waste_extra_pieces, markup_override_pct",
    )
    .eq("id", jobId)
    .maybeSingle();
  if (jErr) throw new Error(jErr.message);
  if (!job) throw new Error("Job not found: " + jobId);
  const jid = job.id as string;
  const jobMarkupOverride = (job as { markup_override_pct: number | null }).markup_override_pct;

  const { data: est, error: estErr } = await supabase
    .from("estimates")
    .select("job_type, name")
    .eq("id", job.estimate_id as string)
    .maybeSingle();
  if (estErr) throw new Error(estErr.message);
  const jt = ((est?.job_type as JobType) ?? DEFAULT_JOB_TYPE);
  const jtPath = getJobPath(jt);


      // Common: backsplash row
      const { data: bs } = await supabase
        .from("job_backsplashes")
        .select("type, backsplash_height, total_width, grill_width, grill_height, ceiling_height, tile_waste_pct")
        .eq("job_id", jid)
        .maybeSingle();

      // Common: countertop selection (frozen rate + level + type label)
      const { data: ctSelRow } = await supabase
        .from("job_countertop_selection")
        .select("price_per_sf, countertop_level_id")
        .eq("job_id", jid)
        .maybeSingle();
      let ctRate: number | null = null;
      let ctTypeLabel = "";
      let ctLevelLabel = "";
      if (ctSelRow?.countertop_level_id) {
        const { data: lvl } = await supabase
          .from("countertop_levels")
          .select("countertop_type, label")
          .eq("id", ctSelRow.countertop_level_id as string)
          .maybeSingle();
        if (lvl) {
          const t = String(lvl.countertop_type ?? "");
          ctTypeLabel = t ? t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() : "";
          ctLevelLabel = String(lvl.label ?? "");
        }
        if (ctSelRow.price_per_sf != null) ctRate = Number(ctSelRow.price_per_sf);
      }

      // Common: manual countertop dim inputs (granite tops + riser dims)
      const { data: miCt } = await supabase
        .from("job_manual_inputs")
        .select("granite_tops_sf, riser_width_in, riser_height_in")
        .eq("job_id", jid)
        .maybeSingle();
      const manualCt: {
        graniteTopsSf?: number;
        riserWidthIn?: number;
        riserHeightIn?: number;
      } = {};
      if (miCt?.granite_tops_sf != null) manualCt.graniteTopsSf = Number(miCt.granite_tops_sf);
      if (miCt?.riser_width_in != null) manualCt.riserWidthIn = Number(miCt.riser_width_in);
      if (miCt?.riser_height_in != null) manualCt.riserHeightIn = Number(miCt.riser_height_in);

      const [cmRes, mdRes] = await Promise.all([
        supabase.from("category_markups").select("category, markup_pct"),
        supabase.from("materials").select("name, default_markup_pct").not("default_markup_pct", "is", null),
      ]);
      if (cmRes.error) throw new Error(cmRes.error.message);
      if (mdRes.error) throw new Error(mdRes.error.message);
      const categoryMarkups: Record<string, number> = {};
      for (const r of cmRes.data ?? []) {
        if (r.category != null && r.markup_pct != null) categoryMarkups[String(r.category)] = Number(r.markup_pct);
      }
      const materialDefaults: Record<string, number> = {};
      for (const r of mdRes.data ?? []) {
        if (r.name != null && r.default_markup_pct != null) materialDefaults[String(r.name)] = Number(r.default_markup_pct);
      }
      const markups = {
        systemDefaultPct: 0.3,
        categoryMarkups,
        materialDefaults,
        customerOverridePct: jobMarkupOverride == null ? undefined : Number(jobMarkupOverride),
      };
      const allLines: PricedLine[] = [];
      const idByName: Record<string, string> = {};
      // Snapshot: appliance line calc_reference → model_number, written into
      // line_items.model_number so the Internal + Customer views can show it.
      const modelNumberByRef = new Map<string, string | null>();

      if (jtPath === "hdpe_composite") {
        const { data: hi, error: hErr } = await supabase
          .from("hdpe_job_inputs")
          .select("total_linear_feet, price_per_lf_snapshot, cabinetry_catalog_id")
          .eq("job_id", jid)
          .maybeSingle();
        if (hErr) throw new Error(hErr.message);
        if (!hi || !hi.total_linear_feet || !hi.price_per_lf_snapshot) {
          throw new Error("HDPE cabinetry inputs missing — fill Details first.");
        }
        let productName = "Cabinetry";
        if (hi.cabinetry_catalog_id) {
          const { data: cc } = await supabase
            .from("cabinetry_catalog")
            .select("product_name")
            .eq("id", hi.cabinetry_catalog_id as string)
            .maybeSingle();
          if (cc?.product_name) productName = cc.product_name as string;
        }
        allLines.push(
          ...priceCabinetry(
            Number(hi.total_linear_feet),
            Number(hi.price_per_lf_snapshot),
            productName,
          ),
        );

        // Non-structural takeoff pass for HDPE: covers backsplash + countertop.
        // Structure arrays stay empty; manual carries the countertop dims.
        if (bs || ctRate != null) {
          const bInput: JobInput = {
            backsplash: bs
              ? {
                  type: bs.type as "A" | "B" | "C" | "D",
                  backsplashHeight: Number(bs.backsplash_height ?? 0),
                  totalWidth: Number(bs.total_width ?? 0),
                  grillWidth: Number(bs.grill_width ?? 0),
                  grillHeight: Number(bs.grill_height ?? 0),
                  ceilingHeight: Number(bs.ceiling_height ?? 0),
                  ...(bs.tile_waste_pct == null ? {} : { tileWastePct: Number(bs.tile_waste_pct) }),
                }
              : undefined,
            manual: manualCt,
          };
          const bResult = calculateTakeoff(bInput);
          if (bResult.backsplash) {
            const { data: bsCat, error: bsErr } = await supabase
              .from("backsplash_catalog")
              .select("material, price_per_sf");
            if (bsErr) throw new Error("backsplash_catalog read failed: " + bsErr.message);
            const rate = (m: string) =>
              Number((bsCat ?? []).find((r) => r.material === m)?.price_per_sf);
            allLines.push(
              ...priceBacksplash(
                bResult.backsplash,
                {
                  tilePerSf: rate("tile"),
                  granitePerSf: rate("granite"),
                  stonePerSf: rate("stone"),
                },
                markups,
                {
                  totalWidth: bs?.total_width == null ? undefined : Number(bs.total_width),
                  backsplashHeight: bs?.backsplash_height == null ? undefined : Number(bs.backsplash_height),
                  grillWidth: bs?.grill_width == null ? undefined : Number(bs.grill_width),
                  grillHeight: bs?.grill_height == null ? undefined : Number(bs.grill_height),
                },
              ),
            );
          }
          if (ctRate != null) {
            // NEVER pass result.totalGraniteSf — backsplash already prices its granite.
            allLines.push(
              ...priceCountertop(
                { graniteTopsSf: bResult.graniteTopsSf, graniteRiserSf: bResult.graniteRiserSf },
                ctRate,
                ctTypeLabel,
                ctLevelLabel,
                markups,
              ),
            );
          }
        }
      } else if (jtPath === "framed_finished") {
        // Framed: load all structure rows
        const [{ data: cabs }, { data: backs }, { data: cols }, { data: mi }] = await Promise.all([
          supabase
            .from("job_cabinets")
            .select("kind, height, depth, width, uprights, returns, width_count, linear_to_finish, corner_count")
            .eq("job_id", jid)
            .order("position"),
          supabase
            .from("job_backwalls")
            .select("height, width, uprights, linear_to_finish, corner_count")
            .eq("job_id", jid)
            .order("position"),
          supabase
            .from("job_columns")
            .select("height, support_bracket_length, support_bracket_count")
            .eq("job_id", jid)
            .order("position"),
          supabase
            .from("job_manual_inputs")
            .select("schluter_sticks")
            .eq("job_id", jid)
            .maybeSingle(),
        ]);

        const input: JobInput = {
          takeoffName: (job.takeoff_name as string) ?? est?.name ?? "Takeoff",
          cabinets: ((cabs ?? []) as Array<Record<string, unknown>>).map((r) => ({
            kind: r.kind as "2x2" | "2x3",
            height: r.height == null ? undefined : Number(r.height),
            depth: r.depth == null ? undefined : Number(r.depth),
            width: r.width == null ? undefined : Number(r.width),
            uprights: r.uprights == null ? undefined : Number(r.uprights),
            returns: r.returns == null ? undefined : Number(r.returns),
            widthCount: r.width_count == null ? undefined : Number(r.width_count),
            linearToFinish: r.linear_to_finish == null ? undefined : Number(r.linear_to_finish),
            cornerCount: r.corner_count == null ? undefined : Number(r.corner_count),
          })),
          backwalls: ((backs ?? []) as Array<Record<string, unknown>>).map((r) => ({
            height: r.height == null ? undefined : Number(r.height),
            width: r.width == null ? undefined : Number(r.width),
            uprights: r.uprights == null ? undefined : Number(r.uprights),
            linearToFinish: r.linear_to_finish == null ? undefined : Number(r.linear_to_finish),
            cornerCount: r.corner_count == null ? undefined : Number(r.corner_count),
          })),
          columns: ((cols ?? []) as Array<Record<string, unknown>>).map((r) => ({
            height: r.height == null ? undefined : Number(r.height),
            supportBracketLength:
              r.support_bracket_length == null ? undefined : Number(r.support_bracket_length),
            supportBracketCount:
              r.support_bracket_count == null ? undefined : Number(r.support_bracket_count),
          })),
          finishes: {
            stone: !!job.finish_stone,
            normalTile: !!job.finish_normal_tile,
            largeFormatTile: !!job.finish_large_format_tile,
          },
          tileWastePct: job.tile_waste_pct == null ? undefined : Number(job.tile_waste_pct),
          largeFormat: job.finish_large_format_tile
            ? {
                tileWidthIn:
                  job.lf_tile_width_in == null ? undefined : Number(job.lf_tile_width_in),
                tileHeightIn:
                  job.lf_tile_height_in == null ? undefined : Number(job.lf_tile_height_in),
                wasteExtraPieces:
                  job.lf_waste_extra_pieces == null
                    ? undefined
                    : Number(job.lf_waste_extra_pieces),
              }
            : undefined,
          backsplash: bs
            ? {
                type: bs.type as "A" | "B" | "C" | "D",
                backsplashHeight: bs.backsplash_height == null ? undefined : Number(bs.backsplash_height),
                totalWidth: bs.total_width == null ? undefined : Number(bs.total_width),
                grillWidth: bs.grill_width == null ? undefined : Number(bs.grill_width),
                grillHeight: bs.grill_height == null ? undefined : Number(bs.grill_height),
                ceilingHeight: bs.ceiling_height == null ? undefined : Number(bs.ceiling_height),
                ...(bs.tile_waste_pct == null ? {} : { tileWastePct: Number(bs.tile_waste_pct) }),
              }
            : undefined,
          manual: {
            ...(mi?.schluter_sticks != null
              ? { schluterSticks: Number(mi.schluter_sticks) }
              : {}),
            ...manualCt,
          },
        };

        const result = calculateTakeoff(input);

        // Clean-core pricing
        const { data: mats, error: matsErr } = await supabase
          .from("materials")
          .select("id, name")
          .in("name", CLEAN_CORE_NAMES);
        if (matsErr) throw new Error("materials read failed: " + matsErr.message);
        if (!mats || mats.length === 0) throw new Error("No clean-core materials found.");

        const matIds = mats.map((m) => m.id as string);
        const { data: prc, error: prcErr } = await supabase
          .from("material_prices")
          .select("material_id, unit_cost")
          .eq("is_current", true)
          .in("material_id", matIds);
        if (prcErr) throw prcErr;

        const priceByMat = new Map<string, number>(
          (prc ?? []).map((p) => [p.material_id as string, Number(p.unit_cost)]),
        );
        const prices: Record<string, number> = {};
        for (const m of mats) {
          idByName[m.name as string] = m.id as string;
          const p = priceByMat.get(m.id as string);
          if (p != null) prices[m.name as string] = p;
        }
        allLines.push(...priceLineItems(result, { prices, markups }).lines);

        // Stone
        if (result.stoneFlatsSf != null || result.stoneCorners != null) {
          const { data: stoneCat, error: sErr } = await supabase
            .from("stone_catalog")
            .select("kind, price_per_sf, material_id");
          if (sErr) throw sErr;
          const flats = (stoneCat ?? []).find((s) => s.kind === "flats");
          const corners = (stoneCat ?? []).find((s) => s.kind === "corners");
          if (flats && corners) {
            allLines.push(
              ...priceStone(
                result,
                {
                  flatsPricePerSf: Number(flats.price_per_sf),
                  cornerPricePerSf: Number(corners.price_per_sf),
                  cornerCoverageSf: STONE_CORNER_COVERAGE_SF,
                },
                markups,
              ),
            );
            if (flats.material_id) idByName["Stone flats"] = flats.material_id as string;
            if (corners.material_id) idByName["Stone corners"] = corners.material_id as string;
          }
        }

        // Tile (finish)
        if (result.normalTileSf != null || result.largeFormatTileSf != null) {
          const { data: tileCat, error: tErr } = await supabase
            .from("tile_catalog")
            .select("tile_type, price_per_sf");
          if (tErr) throw new Error("tile_catalog read failed: " + tErr.message);
          const nt = tileCat?.find((t) => t.tile_type === "normal");
          const lft = tileCat?.find((t) => t.tile_type === "large_format");
          if (nt && lft) {
            allLines.push(
              ...priceTile(
                result,
                {
                  normalPricePerSf: Number(nt.price_per_sf),
                  largeFormatPricePerSf: Number(lft.price_per_sf),
                },
                markups,
              ),
            );
          }
        }

        // Backsplash
        if (result.backsplash) {
          const { data: bsCat, error: bcErr } = await supabase
            .from("backsplash_catalog")
            .select("material, price_per_sf");
          if (bcErr) throw new Error("backsplash_catalog read failed: " + bcErr.message);
          const rate = (m: string) =>
            Number((bsCat ?? []).find((r) => r.material === m)?.price_per_sf);
          allLines.push(
            ...priceBacksplash(
              result.backsplash,
              {
                tilePerSf: rate("tile"),
                granitePerSf: rate("granite"),
                stonePerSf: rate("stone"),
              },
              markups,
              {
                totalWidth: bs?.total_width == null ? undefined : Number(bs.total_width),
                backsplashHeight: bs?.backsplash_height == null ? undefined : Number(bs.backsplash_height),
                grillWidth: bs?.grill_width == null ? undefined : Number(bs.grill_width),
                grillHeight: bs?.grill_height == null ? undefined : Number(bs.grill_height),
              },
            ),
          );
        }

        // Schluter
        if (result.schluterSticks && prices["Schluter strip"] != null) {
          allLines.push(
            ...priceSchluter(result.schluterSticks, prices["Schluter strip"], markups),
          );
        }

        // Countertop — NEVER pass result.totalGraniteSf; backsplash owns that.
        if (ctRate != null) {
          allLines.push(
            ...priceCountertop(
              { graniteTopsSf: result.graniteTopsSf, graniteRiserSf: result.graniteRiserSf },
              ctRate,
              ctTypeLabel,
              ctLevelLabel,
              markups,
            ),
          );
        }
      }

      // Plumbing fixture inputs are read in the trades block below and reused
      // by the standard items block; declared here so both blocks can see it.
      let plumbingFixtures: {
        sinkChoice: "standard" | "full" | null;
        faucetChoice: "standard" | "allowance" | null;
        faucetAllowanceAmount: number | null;
      } = { sinkChoice: null, faucetChoice: null, faucetAllowanceAmount: null };

      let electricTierLabel: string | null = null;
      let gasTierLabel: string | null = null;

      // Trades — no engine dependency; read trade rows for both job types.
      {
        const [
          { data: eRow, error: eErr },
          { data: eAdd, error: eAErr },
          { data: gRow, error: gErr },
          { data: pRow, error: pErr },
        ] = await Promise.all([
          supabase.from("job_electric").select("amount, electric_tier_id").eq("job_id", jid).maybeSingle(),
          supabase.from("job_electric_addons").select("id, label, amount, unit").eq("job_id", jid),
          supabase.from("job_gas").select("amount, gas_tier_id").eq("job_id", jid).maybeSingle(),
          supabase
            .from("job_plumbing")
            .select("amount, sink_material_id, faucet_material_id, faucet_allowance_amount")
            .eq("job_id", jid)
            .maybeSingle(),
        ]);
        if (eErr) throw new Error("job_electric read failed: " + eErr.message);
        if (eAErr) throw new Error("job_electric_addons read failed: " + eAErr.message);
        if (gErr) throw new Error("job_gas read failed: " + gErr.message);
        if (pErr) throw new Error("job_plumbing read failed: " + pErr.message);

        // Resolve tier labels for description rebrand (price-stripped).
        const etid = (eRow as { electric_tier_id?: string | null } | null)?.electric_tier_id ?? null;
        const gtid = (gRow as { gas_tier_id?: string | null } | null)?.gas_tier_id ?? null;
        if (etid) {
          const { data: et } = await supabase
            .from("electric_tiers").select("label").eq("id", etid).maybeSingle();
          if (et?.label) electricTierLabel = String(et.label);
        }
        if (gtid) {
          const { data: gt } = await supabase
            .from("gas_tiers").select("label").eq("id", gtid).maybeSingle();
          if (gt?.label) gasTierLabel = String(gt.label);
        }


        const tradesInput: TradeAllowanceInputs = {
          electricAmount: eRow ? Number(eRow.amount ?? 0) : undefined,
          electricAddons: (eAdd ?? []).map((a) => ({
            id: a.id as string,
            label: (a.label as string) ?? "Add-on",
            amount: Number(a.amount ?? 0),
            unit: (a.unit as string | null) ?? undefined,
          })),
          gasAmount: gRow ? Number(gRow.amount ?? 0) : undefined,
          plumbingAmount: pRow ? Number(pRow.amount ?? 0) : undefined,
        };
        allLines.push(...priceTrades(tradesInput, markups));

        // Resolve sink/faucet FK ids → sku → choice for priceStandardItems below.
        if (pRow) {
          const ids = [pRow.sink_material_id, pRow.faucet_material_id].filter(
            (x): x is string => !!x,
          );
          let skuById = new Map<string, string>();
          if (ids.length > 0) {
            const { data: pMats, error: pmErr } = await supabase
              .from("materials")
              .select("id, sku")
              .in("id", ids);
            if (pmErr) throw new Error("materials (plumbing fixtures) read failed: " + pmErr.message);
            skuById = new Map((pMats ?? []).map((m) => [m.id as string, m.sku as string]));
          }
          const sinkSku = pRow.sink_material_id ? skuById.get(pRow.sink_material_id as string) ?? null : null;
          const faucetSku = pRow.faucet_material_id ? skuById.get(pRow.faucet_material_id as string) ?? null : null;
          plumbingFixtures = {
            sinkChoice:
              sinkSku === "PLUMB-SINK-STD" ? "standard"
              : sinkSku === "PLUMB-SINK-FULL" ? "full"
              : null,
            faucetChoice:
              faucetSku === "PLUMB-FAUCET-STD" ? "standard"
              : faucetSku === "PLUMB-FAUCET-ALLOW" ? "allowance"
              : null,
            faucetAllowanceAmount:
              pRow.faucet_allowance_amount == null
                ? null
                : Number(pRow.faucet_allowance_amount),
          };
        }
      }

      // Appliances — billed at snapshot retail (MAP); internal Unit Cost / Margin / Profit
      // reflect Josh's true dealer cost via brand_markup.dealer_discount_pct (snapshotted
      // on the row; fallback to current brand_markup lookup; fallback to 0).
      {
        const { data: aRows, error: aErr } = await supabase
          .from("job_appliances")
          .select("id, item_name, brand, model_number, retail_price_map, quantity, dealer_discount_pct")
          .eq("job_id", jid);
        if (aErr) throw new Error("job_appliances read failed: " + aErr.message);
        const rows = (aRows ?? []) as Array<Record<string, unknown>>;

        // Fallback lookup for rows with NULL snapshot (added before this change).
        const brandsNeedingLookup = Array.from(
          new Set(
            rows
              .filter((r) => r.dealer_discount_pct == null && r.brand != null)
              .map((r) => r.brand as string),
          ),
        );
        const brandDisc = new Map<string, number | null>();
        if (brandsNeedingLookup.length > 0) {
          const { data: bm, error: bmErr } = await supabase
            .from("brand_markup")
            .select("brand, dealer_discount_pct")
            .in("brand", brandsNeedingLookup);
          if (bmErr) throw new Error("brand_markup read failed: " + bmErr.message);
          for (const r of (bm ?? []) as Array<Record<string, unknown>>) {
            brandDisc.set(
              r.brand as string,
              r.dealer_discount_pct == null ? null : Number(r.dealer_discount_pct),
            );
          }
        }

        // Snapshot appliance model_number onto line_items.model_number,
        // keyed by the appliance:<id> calc_reference used below.
        for (const r of rows) {
          const id = r.id as string;
          const mn = (r.model_number as string | null) ?? null;
          modelNumberByRef.set(`appliance:${id}`, mn);
        }

        const items = rows.map((r) => ({
          id: r.id as string,
          itemName: (r.item_name as string) ?? "Appliance",
          brand: (r.brand as string | null) ?? null,
          retailPriceMap: Number(r.retail_price_map ?? 0),
          quantity: Number(r.quantity ?? 1),
        }));
        const applianceLines = priceAppliances(items);

        // Override per-line internal cost numbers with true dealer cost.
        // Customer-facing line_total is unchanged (still qty × MAP).
        for (let i = 0; i < applianceLines.length; i++) {
          const r = rows[i];
          const snap = r.dealer_discount_pct;
          const disc =
            snap != null
              ? Number(snap)
              : (() => {
                  const b = r.brand as string | null;
                  const v = b != null ? brandDisc.get(b) : null;
                  return v == null ? 0 : v;
                })();
          const safeDisc = disc >= 1 ? 0 : disc; // guard against pathological data
          const line = applianceLines[i];
          const retail = line.unitCost; // priceAppliances set this to retail MAP
          line.unitCost = Math.round(retail * (1 - safeDisc) * 100) / 100;
          line.marginPct = safeDisc === 0 ? 0 : safeDisc / (1 - safeDisc);
          // lineTotal intentionally unchanged.
        }
        allLines.push(...applianceLines);
      }


      // Labor — MANY rows per version; per-version adjustment lives on jobs.
      {
        const [{ data: lRows, error: lErr }, { data: adjRow, error: adjErr }] =
          await Promise.all([
            supabase
              .from("job_labor")
              .select("id, label, labor_days, day_rate, sort_order")
              .eq("job_id", jid)
              .order("sort_order"),
            supabase
              .from("jobs")
              .select("labor_difficulty_travel_adjustment")
              .eq("id", jid)
              .maybeSingle(),
          ]);
        if (lErr) throw new Error("job_labor read failed: " + lErr.message);
        if (adjErr) throw new Error("jobs adjustment read failed: " + adjErr.message);
        const laborRows = ((lRows ?? []) as Array<Record<string, unknown>>).map((r) => ({
          id: r.id as string,
          label: ((r.label as string | null) ?? "").trim() || "Labor",
          laborDays: r.labor_days == null ? 0 : Number(r.labor_days),
          dayRate: r.day_rate == null ? 0 : Number(r.day_rate),
        }));
        const laborAdj =
          (adjRow as { labor_difficulty_travel_adjustment: number | null } | null)
            ?.labor_difficulty_travel_adjustment ?? 0;
        allLines.push(...priceLabor(laborRows, Number(laborAdj), markups));
      }


      // Standard items — universal nails catch-all (always) + HDPE inclusions
      // (HDPE only). No engine dependency; reads hdpe_job_inputs directly.
      if (jtPath !== "blank") {
        const stdJobType: "framed_finished" | "hdpe_composite" = jtPath;
        let hdpeInputs: {
          drawerCount?: number | null;
          trashPulloutCount?: number | null;
          pvcLedgerIncluded?: boolean | null;
          cabinetHardwareAllowanceAmount?: number | null;
        } | undefined;
        if (jtPath === "hdpe_composite") {
          const { data: hi, error: hiErr } = await supabase
            .from("hdpe_job_inputs")
            .select("drawer_count, trash_pullout_count, pvc_ledger_included, cabinet_hardware_allowance_amount")
            .eq("job_id", jid)
            .maybeSingle();
          if (hiErr) throw new Error("hdpe_job_inputs read failed: " + hiErr.message);
          const r = (hi ?? {}) as Record<string, unknown>;
          hdpeInputs = {
            drawerCount: r.drawer_count == null ? 0 : Number(r.drawer_count),
            trashPulloutCount: r.trash_pullout_count == null ? 0 : Number(r.trash_pullout_count),
            pvcLedgerIncluded: !!r.pvc_ledger_included,
            cabinetHardwareAllowanceAmount:
              r.cabinet_hardware_allowance_amount == null
                ? 0
                : Number(r.cabinet_hardware_allowance_amount),
          };
        }

        // Collect names that priceStandardItems will look up (fixed-cost lines only).
        const stdNames: string[] = ["Nails, screws, hardware & misc material"];
        if (jtPath === "hdpe_composite") {
          if ((hdpeInputs?.drawerCount ?? 0) > 0) stdNames.push("Drawer slides (stainless)");
          if ((hdpeInputs?.trashPulloutCount ?? 0) > 0) stdNames.push("Trash-pullout slides (stainless)");
          if (hdpeInputs?.pvcLedgerIncluded) stdNames.push("PVC ledger for cabinet mounting");
        }
        // Plumbing fixtures — fixed-cost lines need a price lookup.
        if (plumbingFixtures.sinkChoice === "standard") stdNames.push("Standard sink (bar/prep)");
        if (plumbingFixtures.sinkChoice === "full") stdNames.push("Full-size kitchen sink");
        if (plumbingFixtures.faucetChoice === "standard") stdNames.push("Standard faucet");

        // Allowance lines need material_id resolution but NOT a price lookup.
        const extraAllowNames: string[] = [];
        if (jtPath === "hdpe_composite") extraAllowNames.push("Cabinet hardware allowance");
        if (plumbingFixtures.faucetChoice === "allowance") extraAllowNames.push("Faucet allowance");
        const allNames = Array.from(new Set([...stdNames, ...extraAllowNames]));

        const { data: stdMats, error: smErr } = await supabase
          .from("materials")
          .select("id, name")
          .in("name", allNames);
        if (smErr) throw new Error("materials read failed: " + smErr.message);
        const stdMatIds = (stdMats ?? []).map((m) => m.id as string);
        const { data: stdPrc, error: spErr } = await supabase
          .from("material_prices")
          .select("material_id, unit_cost")
          .eq("is_current", true)
          .in("material_id", stdMatIds);
        if (spErr) throw new Error("material_prices read failed: " + spErr.message);
        const stdPriceByMat = new Map<string, number>(
          (stdPrc ?? []).map((p) => [p.material_id as string, Number(p.unit_cost)]),
        );
        const stdPrices: Record<string, number> = {};
        for (const m of stdMats ?? []) {
          const nm = m.name as string;
          idByName[nm] = m.id as string;
          const c = stdPriceByMat.get(m.id as string);
          if (c != null) stdPrices[nm] = c;
        }

        const stdLines = priceStandardItems({
          jobType: stdJobType,
          prices: stdPrices,
          markups,
          ...(hdpeInputs ? { hdpe: hdpeInputs } : {}),
          plumbing: {
            sinkChoice: plumbingFixtures.sinkChoice,
            faucetChoice: plumbingFixtures.faucetChoice,
            faucetAllowanceAmount: plumbingFixtures.faucetAllowanceAmount,
          },
        });
        allLines.push(...stdLines);
      }

      // Customer-document grouping: split the combined "trades" section
      // emitted by the frozen pricing engine into per-trade sections
      // (electric / gas / plumbing) and co-locate the plumbing sink/faucet
      // fixture lines under the "Plumbing" heading. Rebrand at the
      // persistence layer only — frozen modules are untouched.
      const stripPrice = (s: string): string =>
        s.replace(/\s+[—–-]\s*\$[\d,]+(?:\.\d+)?\s*$/, "").trim();
      for (const l of allLines) {
        if (l.calcReference === "trade:electric") {
          l.section = "electric";
          if (electricTierLabel) l.description = stripPrice(electricTierLabel);
        } else if (l.calcReference.startsWith("trade:electric_addon:")) {
          l.section = "electric";
        } else if (l.calcReference === "trade:gas") {
          l.section = "gas";
          if (gasTierLabel) l.description = stripPrice(gasTierLabel);
        } else if (
          l.calcReference === "trade:plumbing" ||
          l.calcReference === "plumbing:sink" ||
          l.calcReference === "plumbing:faucet"
        ) {
          l.section = "plumbing";
        }
      }







      // Upsert by calc_reference: match existing computed rows, update them; insert new; delete leftover.
      // Respect override-lock: if is_overridden, only refresh computed_* columns; leave canonical values.
      const { data: existing, error: exErr } = await supabase
        .from("line_items")
        .select("id, calc_reference, is_overridden")
        .eq("job_id", jid)
        .eq("line_source", "computed");
      if (exErr) throw new Error("line_items read failed: " + exErr.message);

      const existingByRef = new Map<string, { id: string; is_overridden: boolean }>();
      const orphanIds: string[] = [];
      for (const r of (existing ?? []) as { id: string; calc_reference: string | null; is_overridden: boolean }[]) {
        if (r.calc_reference) existingByRef.set(r.calc_reference, { id: r.id, is_overridden: !!r.is_overridden });
        else orphanIds.push(r.id);
      }

      const newRefs = new Set(allLines.map((l) => l.calcReference));
      const toDelete = [
        ...orphanIds,
        ...Array.from(existingByRef.entries())
          .filter(([ref]) => !newRefs.has(ref))
          .map(([, v]) => v.id),
      ];

      for (const line of allLines) {
        const existingRow = existingByRef.get(line.calcReference);
        const isCountertop = line.calcReference.startsWith("countertop:");
        const basePayload: Record<string, unknown> = {
          job_id: jid,
          line_source: "computed",
          section: line.section,
          sort_order: line.sortOrder,
          description: line.description,
          unit: line.unit,
          computed_quantity: line.quantity,
          computed_unit_cost: line.unitCost,
          computed_margin_pct: line.marginPct,
          calc_reference: line.calcReference,
          material_id: idByName[line.materialName] ?? null,
          model_number: modelNumberByRef.get(line.calcReference) ?? null,
        };
        // Default show_price/show_cost stay FALSE for all lines (DB default);
        // Josh toggles per-line visibility manually.
        if (existingRow) {
          const payload = existingRow.is_overridden
            ? basePayload
            : {
                ...basePayload,
                quantity: line.quantity,
                unit_cost: line.unitCost,
                margin_pct: line.marginPct,
                line_total: line.lineTotal,
              };
          const { error: uErr } = await supabase
            .from("line_items")
            .update(payload)
            .eq("id", existingRow.id);
          if (uErr) throw new Error("line_items update failed: " + uErr.message);
        } else {
          const insertPayload = {
            ...basePayload,
            quantity: line.quantity,
            unit_cost: line.unitCost,
            margin_pct: line.marginPct,
            line_total: line.lineTotal,
            is_overridden: false,
          };
          const { error: iErr } = await supabase.from("line_items").insert(insertPayload);
          if (iErr) throw new Error("line_items insert failed: " + iErr.message);
        }
      }

      if (toDelete.length) {
        const { error: dErr } = await supabase
          .from("line_items")
          .delete()
          .in("id", toDelete);
        if (dErr) throw new Error("line_items delete failed: " + dErr.message);
      }
}
