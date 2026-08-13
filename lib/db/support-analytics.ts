import "server-only";

import { withDatabaseReadRetry } from "@/lib/database";
import type {
  ProviderProductQualityRow,
  ProviderQualityRow,
  ShopProductQualityRow,
  ShopProductSourceComparison,
  WaitingProviderCase,
  WarrantyAnalyticsFilterOption,
  WarrantyAnalyticsFilters,
  WarrantyAnalyticsOverview,
  WarrantyDataQuality,
  WarrantyIssueBreakdown,
  WarrantyResolutionBreakdown,
  WarrantyTrendPoint,
} from "@/types";

type ProviderQualityDbRow = Omit<
  ProviderQualityRow,
  "qualityLabel" | "qualityReasons"
>;

const providerFilterSql = (filters: WarrantyAnalyticsFilters) => ({
  providerCode: filters.providerCode,
  shopProductId: filters.shopProductId,
});

export async function getWarrantyOverview(
  filters: WarrantyAnalyticsFilters,
): Promise<WarrantyAnalyticsOverview> {
  const { providerCode, shopProductId } = providerFilterSql(filters);
  const [row] = await withDatabaseReadRetry(
    (sql) => sql<
      Array<{
        delivered_originals: number;
        support_affected_originals: number;
        warranty_affected_originals: number;
        replacement_affected_originals: number;
        replacement_records: number;
        replacement_cost: number;
        gross_profit: number;
        average_resolution_hours: number | null;
        median_resolution_hours: number | null;
        median_provider_response_hours: number | null;
      }>
    >`
    with recursive fulfillment_roots as (
      select id, id as root_id from private.order_fulfillment_records where record_type = 'ORIGINAL'
      union all
      select child.id, parent.root_id
      from private.order_fulfillment_records child
      join fulfillment_roots parent on child.replacement_of_id = parent.id
    ), filtered_originals as (
      select original.*
      from private.order_fulfillment_records original
      where original.record_type = 'ORIGINAL'
        and original.delivered_at >= ${filters.from}::timestamptz and original.delivered_at < ${filters.to}::timestamptz
        and (${providerCode}::text is null or original.provider_code_snapshot = ${providerCode})
        and (${filters.providerState} = 'ALL' or original.provider_code_snapshot in (
          select provider.code from private.providers provider
          where (${filters.providerState} = 'ACTIVE' and provider.archived_at is null)
            or (${filters.providerState} = 'ARCHIVED' and provider.archived_at is not null)
        ))
        and (${shopProductId}::uuid is null or original.shop_product_id_snapshot = ${shopProductId}::uuid)
    ), filtered_cases as (
      select support_case.*, roots.root_id
      from private.support_cases support_case
      join fulfillment_roots roots on roots.id = support_case.target_fulfillment_record_id
      join private.order_fulfillment_records original on original.id = roots.root_id
      where support_case.created_at >= ${filters.from}::timestamptz and support_case.created_at < ${filters.to}::timestamptz
        and (${providerCode}::text is null or original.provider_code_snapshot = ${providerCode})
        and (${filters.providerState} = 'ALL' or original.provider_code_snapshot in (
          select provider.code from private.providers provider
          where (${filters.providerState} = 'ACTIVE' and provider.archived_at is null)
            or (${filters.providerState} = 'ARCHIVED' and provider.archived_at is not null)
        ))
        and (${shopProductId}::uuid is null or original.shop_product_id_snapshot = ${shopProductId}::uuid)
    ), filtered_replacements as (
      select replacement.*, roots.root_id
      from private.order_fulfillment_records replacement
      join fulfillment_roots roots on roots.id = replacement.id
      join private.order_fulfillment_records original on original.id = roots.root_id
      where replacement.record_type = 'REPLACEMENT'
        and replacement.delivered_at >= ${filters.from}::timestamptz and replacement.delivered_at < ${filters.to}::timestamptz
        and (${providerCode}::text is null or original.provider_code_snapshot = ${providerCode})
        and (${filters.providerState} = 'ALL' or original.provider_code_snapshot in (
          select provider.code from private.providers provider
          where (${filters.providerState} = 'ACTIVE' and provider.archived_at is null)
            or (${filters.providerState} = 'ARCHIVED' and provider.archived_at is not null)
        ))
        and (${shopProductId}::uuid is null or original.shop_product_id_snapshot = ${shopProductId}::uuid)
    ), provider_cycles as (
      select extract(epoch from (response.created_at - contacted.created_at)) / 3600.0 as response_hours
      from private.support_case_events contacted
      join filtered_cases support_case on support_case.id = contacted.case_id
      join lateral (
        select response_event.created_at
        from private.support_case_events response_event
        where response_event.case_id = contacted.case_id
          and response_event.event_type = 'PROVIDER_RESPONSE'
          and response_event.created_at >= contacted.created_at
        order by response_event.created_at, response_event.id limit 1
      ) response on true
      where contacted.event_type = 'PROVIDER_CONTACTED'
    )
    select
      (select count(*) from filtered_originals)::int as delivered_originals,
      (select count(distinct root_id) from filtered_cases)::int as support_affected_originals,
      (select count(distinct root_id) from filtered_cases where request_kind = 'WARRANTY')::int as warranty_affected_originals,
      (select count(distinct root_id) from filtered_replacements)::int as replacement_affected_originals,
      (select count(*) from filtered_replacements)::int as replacement_records,
      coalesce((select sum(cost_price_snapshot) from filtered_replacements), 0)::float8 as replacement_cost,
      coalesce((select sum(sell_price_snapshot - cost_price_snapshot) from filtered_originals), 0)::float8 as gross_profit,
      (select avg(extract(epoch from (resolved_at - created_at)) / 3600.0)::float8 from filtered_cases where status in ('RESOLVED','REJECTED') and resolved_at is not null) as average_resolution_hours,
      (select percentile_cont(0.5) within group (order by extract(epoch from (resolved_at - created_at)) / 3600.0)::float8 from filtered_cases where status in ('RESOLVED','REJECTED') and resolved_at is not null) as median_resolution_hours,
      (select percentile_cont(0.5) within group (order by response_hours)::float8 from provider_cycles) as median_provider_response_hours
  `,
  );
  const delivered = Number(row?.delivered_originals ?? 0);
  const support = Number(row?.support_affected_originals ?? 0);
  const warranty = Number(row?.warranty_affected_originals ?? 0);
  const replacement = Number(row?.replacement_affected_originals ?? 0);
  const replacementCost = Number(row?.replacement_cost ?? 0);
  const grossProfit = Number(row?.gross_profit ?? 0);
  return {
    deliveredOriginals: delivered,
    supportAffectedOriginals: support,
    warrantyAffectedOriginals: warranty,
    replacementAffectedOriginals: replacement,
    replacementRecords: Number(row?.replacement_records ?? 0),
    replacementCost,
    grossProfit,
    netAfterWarranty: grossProfit - replacementCost,
    supportRate: delivered ? support / delivered : 0,
    warrantyRate: delivered ? warranty / delivered : 0,
    replacementRate: delivered ? replacement / delivered : 0,
    averageResolutionHours:
      row?.average_resolution_hours === null ||
      row?.average_resolution_hours === undefined
        ? null
        : Number(row.average_resolution_hours),
    medianResolutionHours:
      row?.median_resolution_hours === null ||
      row?.median_resolution_hours === undefined
        ? null
        : Number(row.median_resolution_hours),
    medianProviderResponseHours:
      row?.median_provider_response_hours === null ||
      row?.median_provider_response_hours === undefined
        ? null
        : Number(row.median_provider_response_hours),
  };
}

export async function getProviderQualityStats(
  filters: WarrantyAnalyticsFilters,
): Promise<ProviderQualityDbRow[]> {
  return withDatabaseReadRetry(
    (sql) => sql<ProviderQualityDbRow[]>`
    with recursive fulfillment_roots as (
      select id, id as root_id from private.order_fulfillment_records where record_type = 'ORIGINAL'
      union all select child.id, parent.root_id from private.order_fulfillment_records child
      join fulfillment_roots parent on child.replacement_of_id = parent.id
    ), provider_keys as (
      select coalesce(original.provider_code_snapshot, 'UNKNOWN') as provider_code,
        (array_agg(original.provider_id order by original.delivered_at desc)
          filter (where original.provider_id is not null))[1] as provider_id,
        (array_agg(coalesce(original.provider_name_snapshot, 'Không rõ nguồn')
          order by original.delivered_at desc))[1] as provider_name,
        bool_or(provider.archived_at is not null) as archived
      from private.order_fulfillment_records original
      left join private.providers provider on provider.code = original.provider_code_snapshot
      where original.record_type = 'ORIGINAL'
        and (${filters.providerCode}::text is null or original.provider_code_snapshot = ${filters.providerCode})
        and (${filters.providerState} = 'ALL'
          or (${filters.providerState} = 'ACTIVE' and provider.id is not null and provider.archived_at is null)
          or (${filters.providerState} = 'ARCHIVED' and provider.archived_at is not null))
        and (${filters.shopProductId}::uuid is null or original.shop_product_id_snapshot = ${filters.shopProductId}::uuid)
      group by coalesce(original.provider_code_snapshot, 'UNKNOWN')
    ), originals as (
      select original.id, original.provider_id, coalesce(original.provider_code_snapshot, 'UNKNOWN') as provider_code,
        original.cost_price_snapshot, original.sell_price_snapshot, original.metadata
      from private.order_fulfillment_records original
      left join private.providers provider on provider.code = original.provider_code_snapshot
      where original.record_type = 'ORIGINAL'
        and original.delivered_at >= ${filters.from}::timestamptz and original.delivered_at < ${filters.to}::timestamptz
        and (${filters.providerCode}::text is null or original.provider_code_snapshot = ${filters.providerCode})
        and (${filters.providerState} = 'ALL'
          or (${filters.providerState} = 'ACTIVE' and provider.id is not null and provider.archived_at is null)
          or (${filters.providerState} = 'ARCHIVED' and provider.archived_at is not null))
        and (${filters.shopProductId}::uuid is null or original.shop_product_id_snapshot = ${filters.shopProductId}::uuid)
    ), cases as (
      select support_case.*, roots.root_id, coalesce(original.provider_code_snapshot, 'UNKNOWN') as provider_code
      from private.support_cases support_case
      join fulfillment_roots roots on roots.id = support_case.target_fulfillment_record_id
      join private.order_fulfillment_records original on original.id = roots.root_id
      left join private.providers provider on provider.code = original.provider_code_snapshot
      where support_case.created_at >= ${filters.from}::timestamptz and support_case.created_at < ${filters.to}::timestamptz
        and (${filters.providerCode}::text is null or original.provider_code_snapshot = ${filters.providerCode})
        and (${filters.providerState} = 'ALL'
          or (${filters.providerState} = 'ACTIVE' and provider.id is not null and provider.archived_at is null)
          or (${filters.providerState} = 'ARCHIVED' and provider.archived_at is not null))
        and (${filters.shopProductId}::uuid is null or original.shop_product_id_snapshot = ${filters.shopProductId}::uuid)
    ), replacements as (
      select replacement.*, roots.root_id, coalesce(original.provider_code_snapshot, 'UNKNOWN') as provider_code
      from private.order_fulfillment_records replacement
      join fulfillment_roots roots on roots.id = replacement.id
      join private.order_fulfillment_records original on original.id = roots.root_id
      left join private.providers provider on provider.code = original.provider_code_snapshot
      where replacement.record_type = 'REPLACEMENT'
        and replacement.delivered_at >= ${filters.from}::timestamptz and replacement.delivered_at < ${filters.to}::timestamptz
        and (${filters.providerCode}::text is null or original.provider_code_snapshot = ${filters.providerCode})
        and (${filters.providerState} = 'ALL'
          or (${filters.providerState} = 'ACTIVE' and provider.id is not null and provider.archived_at is null)
          or (${filters.providerState} = 'ARCHIVED' and provider.archived_at is not null))
        and (${filters.shopProductId}::uuid is null or original.shop_product_id_snapshot = ${filters.shopProductId}::uuid)
    ), original_stats as (
      select provider_code, count(*)::int as delivered,
        sum(cost_price_snapshot)::float8 as original_cost,
        sum(sell_price_snapshot - cost_price_snapshot)::float8 as gross_profit,
        count(*) filter (where metadata->>'sourceConfidence' = 'PARTIAL'
          or coalesce((metadata->>'historicalSourceLossPossible')::boolean, false))::int as partial_records
      from originals group by provider_code
    ), case_stats as (
      select provider_code, count(distinct root_id)::int as support_affected,
        count(distinct root_id) filter (where request_kind = 'WARRANTY')::int as warranty_affected
      from cases group by provider_code
    ), replacement_stats as (
      select provider_code, count(distinct root_id)::int as replacement_affected,
        count(*)::int as replacement_records,
        sum(cost_price_snapshot)::float8 as replacement_cost
      from replacements group by provider_code
    ), case_times as (
      select provider_code,
        avg(extract(epoch from (resolved_at - created_at)) / 3600.0)::float8 as average_hours,
        percentile_cont(0.5) within group (order by extract(epoch from (resolved_at - created_at)) / 3600.0)::float8 as median_hours
      from cases where status in ('RESOLVED','REJECTED') and resolved_at is not null group by provider_code
    ), response_times as (
      select contacted_case.provider_code,
        percentile_cont(0.5) within group (order by extract(epoch from (response.created_at - contacted.created_at)) / 3600.0)::float8 as median_hours
      from private.support_case_events contacted
      join cases contacted_case on contacted_case.id = contacted.case_id
      join lateral (
        select response_event.created_at from private.support_case_events response_event
        where response_event.case_id = contacted.case_id and response_event.event_type = 'PROVIDER_RESPONSE'
          and response_event.created_at >= contacted.created_at
        order by response_event.created_at, response_event.id limit 1
      ) response on true
      where contacted.event_type = 'PROVIDER_CONTACTED' group by contacted_case.provider_code
    ), job_signals as (
      select coalesce(original.provider_code_snapshot, 'UNKNOWN') as provider_code,
        count(*) filter (where job.status = 'FAILED_SAFE')::int as failed_safe,
        count(*) filter (where job.status = 'UNKNOWN')::int as unknown_jobs
      from private.fulfillment_jobs job
      join private.order_fulfillment_records original on original.order_id = job.order_id and original.record_type = 'ORIGINAL'
      left join private.providers provider on provider.code = original.provider_code_snapshot
      where job.created_at >= ${filters.from}::timestamptz and job.created_at < ${filters.to}::timestamptz
        and (${filters.providerCode}::text is null or original.provider_code_snapshot = ${filters.providerCode})
        and (${filters.providerState} = 'ALL'
          or (${filters.providerState} = 'ACTIVE' and provider.id is not null and provider.archived_at is null)
          or (${filters.providerState} = 'ARCHIVED' and provider.archived_at is not null))
        and (${filters.shopProductId}::uuid is null or original.shop_product_id_snapshot = ${filters.shopProductId}::uuid)
      group by coalesce(original.provider_code_snapshot, 'UNKNOWN')
    )
    select key.provider_id as "providerId", key.provider_code as "providerCode", key.provider_name as "providerName",
      key.archived,
      coalesce(original_stats.delivered, 0)::int as "deliveredOriginals",
      coalesce(case_stats.support_affected, 0)::int as "supportAffectedOriginals",
      coalesce(case_stats.warranty_affected, 0)::int as "warrantyAffectedOriginals",
      coalesce(replacement_stats.replacement_affected, 0)::int as "replacementAffectedOriginals",
      coalesce(replacement_stats.replacement_records, 0)::int as "replacementRecords",
      coalesce(case_stats.support_affected, 0)::float8 / greatest(coalesce(original_stats.delivered, 0), 1) as "supportRate",
      coalesce(case_stats.warranty_affected, 0)::float8 / greatest(coalesce(original_stats.delivered, 0), 1) as "warrantyRate",
      coalesce(replacement_stats.replacement_affected, 0)::float8 / greatest(coalesce(original_stats.delivered, 0), 1) as "replacementRate",
      coalesce(original_stats.original_cost, 0)::float8 as "originalCost",
      coalesce(original_stats.gross_profit, 0)::float8 as "grossProfit",
      coalesce(replacement_stats.replacement_cost, 0)::float8 as "replacementCost",
      (coalesce(original_stats.gross_profit, 0) - coalesce(replacement_stats.replacement_cost, 0))::float8 as "netAfterWarranty",
      case when coalesce(original_stats.delivered, 0) > 0
        then (coalesce(original_stats.original_cost, 0) + coalesce(replacement_stats.replacement_cost, 0))::float8 / original_stats.delivered
        else null end as "effectiveCostPerSale",
      case_times.average_hours as "averageResolutionHours", case_times.median_hours as "medianResolutionHours",
      response_times.median_hours as "medianProviderResponseHours",
      coalesce(job_signals.failed_safe, 0)::int as "failedSafeJobs", coalesce(job_signals.unknown_jobs, 0)::int as "unknownJobs",
      coalesce(original_stats.partial_records, 0)::int as "partialRecords"
    from provider_keys key
    left join original_stats on original_stats.provider_code = key.provider_code
    left join case_stats on case_stats.provider_code = key.provider_code
    left join replacement_stats on replacement_stats.provider_code = key.provider_code
    left join case_times on case_times.provider_code = key.provider_code
    left join response_times on response_times.provider_code = key.provider_code
    left join job_signals on job_signals.provider_code = key.provider_code
    where coalesce(original_stats.delivered, 0) > 0
      or coalesce(case_stats.support_affected, 0) > 0
      or coalesce(replacement_stats.replacement_records, 0) > 0
    order by coalesce(case_stats.warranty_affected, 0)::float8 / greatest(coalesce(original_stats.delivered, 0), 1) desc,
      coalesce(original_stats.delivered, 0) desc
  `,
  );
}

export async function getWarrantyTrend(
  filters: WarrantyAnalyticsFilters,
): Promise<WarrantyTrendPoint[]> {
  return withDatabaseReadRetry(
    (sql) => sql<WarrantyTrendPoint[]>`
    with recursive fulfillment_roots as (
      select id, id as root_id from private.order_fulfillment_records where record_type = 'ORIGINAL'
      union all select child.id, parent.root_id from private.order_fulfillment_records child join fulfillment_roots parent on child.replacement_of_id = parent.id
    ), config as (
      select case when ${filters.to}::timestamptz - ${filters.from}::timestamptz <= interval '31 days' then 'day' else 'week' end as bucket
    ), periods as (
      select generate_series(date_trunc(config.bucket, ${filters.from}::timestamptz), date_trunc(config.bucket, ${filters.to}::timestamptz - interval '1 second'), ('1 ' || config.bucket)::interval) as period_start
      from config
    ), sales as (
      select date_trunc(config.bucket, original.delivered_at) as period_start, count(*)::int as delivered
      from private.order_fulfillment_records original
      left join private.providers provider on provider.code = original.provider_code_snapshot
      cross join config
      where original.record_type = 'ORIGINAL' and original.delivered_at >= ${filters.from}::timestamptz and original.delivered_at < ${filters.to}::timestamptz
        and (${filters.providerCode}::text is null or original.provider_code_snapshot = ${filters.providerCode})
        and (${filters.providerState} = 'ALL'
          or (${filters.providerState} = 'ACTIVE' and provider.id is not null and provider.archived_at is null)
          or (${filters.providerState} = 'ARCHIVED' and provider.archived_at is not null))
        and (${filters.shopProductId}::uuid is null or original.shop_product_id_snapshot = ${filters.shopProductId}::uuid)
      group by date_trunc(config.bucket, original.delivered_at)
    ), cases as (
      select date_trunc(config.bucket, support_case.created_at) as period_start, count(distinct roots.root_id)::int as warranty_cases
      from private.support_cases support_case cross join config
      join fulfillment_roots roots on roots.id = support_case.target_fulfillment_record_id
      join private.order_fulfillment_records original on original.id = roots.root_id
      left join private.providers provider on provider.code = original.provider_code_snapshot
      where support_case.request_kind = 'WARRANTY' and support_case.created_at >= ${filters.from}::timestamptz and support_case.created_at < ${filters.to}::timestamptz
        and (${filters.providerCode}::text is null or original.provider_code_snapshot = ${filters.providerCode})
        and (${filters.providerState} = 'ALL'
          or (${filters.providerState} = 'ACTIVE' and provider.id is not null and provider.archived_at is null)
          or (${filters.providerState} = 'ARCHIVED' and provider.archived_at is not null))
        and (${filters.shopProductId}::uuid is null or original.shop_product_id_snapshot = ${filters.shopProductId}::uuid)
      group by date_trunc(config.bucket, support_case.created_at)
    )
    select periods.period_start::text as "periodStart", coalesce(sales.delivered, 0)::int as "deliveredOriginals",
      coalesce(cases.warranty_cases, 0)::int as "warrantyCases"
    from periods left join sales using (period_start) left join cases using (period_start) order by periods.period_start
  `,
  );
}

export async function getWaitingProviderCases(
  filters: WarrantyAnalyticsFilters,
): Promise<WaitingProviderCase[]> {
  return withDatabaseReadRetry(
    (sql) => sql<WaitingProviderCase[]>`
    with recursive fulfillment_roots as (
      select id, id as root_id from private.order_fulfillment_records where record_type = 'ORIGINAL'
      union all select child.id, parent.root_id from private.order_fulfillment_records child
      join fulfillment_roots parent on child.replacement_of_id = parent.id
    )
    select support_case.case_code as "caseCode", coalesce(fulfillment.provider_code_snapshot, 'UNKNOWN') as "providerCode",
      coalesce(fulfillment.provider_name_snapshot, 'Không rõ nguồn') as "providerName", support_case.issue_type as "issueType",
      coalesce(contacted.created_at, support_case.updated_at)::text as "waitingSince",
      (extract(epoch from (now() - coalesce(contacted.created_at, support_case.updated_at))) / 3600.0)::float8 as "waitingHours"
    from private.support_cases support_case
    left join fulfillment_roots roots on roots.id = support_case.target_fulfillment_record_id
    left join private.order_fulfillment_records fulfillment on fulfillment.id = roots.root_id
    left join private.providers provider on provider.code = fulfillment.provider_code_snapshot
    left join lateral (
      select event.created_at from private.support_case_events event
      where event.case_id = support_case.id and event.event_type = 'PROVIDER_CONTACTED'
      order by event.created_at desc, event.id desc limit 1
    ) contacted on true
    where support_case.status = 'WAITING_PROVIDER'
      and (${filters.providerCode}::text is null or fulfillment.provider_code_snapshot = ${filters.providerCode})
      and (${filters.providerState} = 'ALL'
        or (${filters.providerState} = 'ACTIVE' and provider.id is not null and provider.archived_at is null)
        or (${filters.providerState} = 'ARCHIVED' and provider.archived_at is not null))
      and (${filters.shopProductId}::uuid is null or fulfillment.shop_product_id_snapshot = ${filters.shopProductId}::uuid)
    order by coalesce(contacted.created_at, support_case.updated_at) asc limit 12
  `,
  );
}

export async function getWarrantyBreakdowns(filters: WarrantyAnalyticsFilters) {
  return withDatabaseReadRetry(async (sql) => {
    const [issues, resolutions] = await Promise.all([
      sql<WarrantyIssueBreakdown[]>`
        with recursive fulfillment_roots as (
          select id, id as root_id from private.order_fulfillment_records where record_type = 'ORIGINAL'
          union all select child.id, parent.root_id from private.order_fulfillment_records child
          join fulfillment_roots parent on child.replacement_of_id = parent.id
        )
        select support_case.issue_type as "issueType", count(*)::int as count
        from private.support_cases support_case
        left join fulfillment_roots roots on roots.id = support_case.target_fulfillment_record_id
        left join private.order_fulfillment_records fulfillment on fulfillment.id = roots.root_id
        left join private.providers provider on provider.code = fulfillment.provider_code_snapshot
        where support_case.created_at >= ${filters.from}::timestamptz and support_case.created_at < ${filters.to}::timestamptz
          and (${filters.providerCode}::text is null or fulfillment.provider_code_snapshot = ${filters.providerCode})
          and (${filters.providerState} = 'ALL'
            or (${filters.providerState} = 'ACTIVE' and provider.id is not null and provider.archived_at is null)
            or (${filters.providerState} = 'ARCHIVED' and provider.archived_at is not null))
          and (${filters.shopProductId}::uuid is null or fulfillment.shop_product_id_snapshot = ${filters.shopProductId}::uuid)
        group by support_case.issue_type order by count(*) desc`,
      sql<WarrantyResolutionBreakdown[]>`
        with recursive fulfillment_roots as (
          select id, id as root_id from private.order_fulfillment_records where record_type = 'ORIGINAL'
          union all select child.id, parent.root_id from private.order_fulfillment_records child
          join fulfillment_roots parent on child.replacement_of_id = parent.id
        )
        select support_case.resolution_type as "resolutionType", count(*)::int as count
        from private.support_cases support_case
        left join fulfillment_roots roots on roots.id = support_case.target_fulfillment_record_id
        left join private.order_fulfillment_records fulfillment on fulfillment.id = roots.root_id
        left join private.providers provider on provider.code = fulfillment.provider_code_snapshot
        where support_case.created_at >= ${filters.from}::timestamptz and support_case.created_at < ${filters.to}::timestamptz
          and support_case.resolution_type is not null
          and (${filters.providerCode}::text is null or fulfillment.provider_code_snapshot = ${filters.providerCode})
          and (${filters.providerState} = 'ALL'
            or (${filters.providerState} = 'ACTIVE' and provider.id is not null and provider.archived_at is null)
            or (${filters.providerState} = 'ARCHIVED' and provider.archived_at is not null))
          and (${filters.shopProductId}::uuid is null or fulfillment.shop_product_id_snapshot = ${filters.shopProductId}::uuid)
        group by support_case.resolution_type order by count(*) desc`,
    ]);
    return { issues, resolutions };
  });
}

export async function getWarrantyDataQuality(
  filters: WarrantyAnalyticsFilters,
): Promise<WarrantyDataQuality> {
  const [row] = await withDatabaseReadRetry(
    (sql) => sql<
      Array<{
        fulfillment_records: number;
        complete_records: number;
        partial_legacy_records: number;
        replacement_records_missing_cost: number;
      }>
    >`
    with recursive fulfillment_roots as (
      select id, id as root_id from private.order_fulfillment_records where record_type = 'ORIGINAL'
      union all select child.id, parent.root_id from private.order_fulfillment_records child
      join fulfillment_roots parent on child.replacement_of_id = parent.id
    )
    select count(*)::int as fulfillment_records,
      count(*) filter (where not (fulfillment.metadata->>'sourceConfidence' = 'PARTIAL'
        or coalesce((fulfillment.metadata->>'historicalSourceLossPossible')::boolean, false)))::int as complete_records,
      count(*) filter (where fulfillment.metadata->>'sourceConfidence' = 'PARTIAL'
        or coalesce((fulfillment.metadata->>'historicalSourceLossPossible')::boolean, false))::int as partial_legacy_records,
      count(*) filter (where fulfillment.record_type = 'REPLACEMENT'
        and fulfillment.cost_price_snapshot is null)::int as replacement_records_missing_cost
    from private.order_fulfillment_records fulfillment
    join fulfillment_roots roots on roots.id = fulfillment.id
    join private.order_fulfillment_records original on original.id = roots.root_id
    left join private.providers provider on provider.code = original.provider_code_snapshot
    where fulfillment.delivered_at >= ${filters.from}::timestamptz
      and fulfillment.delivered_at < ${filters.to}::timestamptz
      and (${filters.providerCode}::text is null or original.provider_code_snapshot = ${filters.providerCode})
      and (${filters.providerState} = 'ALL'
        or (${filters.providerState} = 'ACTIVE' and provider.id is not null and provider.archived_at is null)
        or (${filters.providerState} = 'ARCHIVED' and provider.archived_at is not null))
      and (${filters.shopProductId}::uuid is null or original.shop_product_id_snapshot = ${filters.shopProductId}::uuid)
  `,
  );
  return {
    fulfillmentRecords: Number(row?.fulfillment_records ?? 0),
    completeRecords: Number(row?.complete_records ?? 0),
    partialLegacyRecords: Number(row?.partial_legacy_records ?? 0),
    replacementRecordsMissingCost: Number(
      row?.replacement_records_missing_cost ?? 0,
    ),
  };
}

export async function getWarrantyAnalyticsFilterOptions(): Promise<{
  providers: WarrantyAnalyticsFilterOption[];
  products: WarrantyAnalyticsFilterOption[];
}> {
  return withDatabaseReadRetry(async (sql) => {
    const [providers, products] = await Promise.all([
      sql<WarrantyAnalyticsFilterOption[]>`
        select option.value, option.label from (
          select distinct on (fulfillment.provider_code_snapshot)
            fulfillment.provider_code_snapshot as value,
            coalesce(fulfillment.provider_name_snapshot, fulfillment.provider_code_snapshot)
              || case when provider.archived_at is not null then ' (đã lưu trữ)' else '' end as label
          from private.order_fulfillment_records fulfillment
          left join private.providers provider on provider.code = fulfillment.provider_code_snapshot
          where fulfillment.provider_code_snapshot is not null
          order by fulfillment.provider_code_snapshot, fulfillment.delivered_at desc
        ) option order by option.label`,
      sql<WarrantyAnalyticsFilterOption[]>`
        select shop_product_id_snapshot::text as value, max(shop_product_name_snapshot) as label
        from private.order_fulfillment_records where shop_product_id_snapshot is not null
        group by shop_product_id_snapshot order by label`,
    ]);
    return { providers, products };
  });
}

export async function getProviderProductQuality(
  filters: WarrantyAnalyticsFilters,
): Promise<ProviderProductQualityRow[]> {
  return withDatabaseReadRetry(
    (sql) => sql<ProviderProductQualityRow[]>`
    with recursive fulfillment_roots as (
      select id, id as root_id from private.order_fulfillment_records where record_type = 'ORIGINAL'
      union all select child.id, parent.root_id from private.order_fulfillment_records child join fulfillment_roots parent on child.replacement_of_id = parent.id
    ), original_snapshots as (
      select original.* from private.order_fulfillment_records original
      left join private.providers provider on provider.code = original.provider_code_snapshot
      where original.record_type = 'ORIGINAL'
        and (${filters.providerCode}::text is null or original.provider_code_snapshot = ${filters.providerCode})
        and (${filters.providerState} = 'ALL'
          or (${filters.providerState} = 'ACTIVE' and provider.id is not null and provider.archived_at is null)
          or (${filters.providerState} = 'ARCHIVED' and provider.archived_at is not null))
        and (${filters.shopProductId}::uuid is null or original.shop_product_id_snapshot = ${filters.shopProductId}::uuid)
    ), sales as (
      select * from original_snapshots
      where delivered_at >= ${filters.from}::timestamptz and delivered_at < ${filters.to}::timestamptz
    ), case_facts as (
      select support_case.request_kind, roots.root_id, original.shop_product_id_snapshot,
        original.shop_product_name_snapshot, original.external_product_id_snapshot,
        original.provider_product_name_snapshot
      from private.support_cases support_case
      join fulfillment_roots roots on roots.id = support_case.target_fulfillment_record_id
      join original_snapshots original on original.id = roots.root_id
      where support_case.created_at >= ${filters.from}::timestamptz and support_case.created_at < ${filters.to}::timestamptz
    ), replacement_facts as (
      select replacement.id, replacement.cost_price_snapshot, roots.root_id,
        original.shop_product_id_snapshot, original.shop_product_name_snapshot,
        original.external_product_id_snapshot, original.provider_product_name_snapshot
      from private.order_fulfillment_records replacement
      join fulfillment_roots roots on roots.id = replacement.id
      join original_snapshots original on original.id = roots.root_id
      where replacement.record_type = 'REPLACEMENT'
        and replacement.delivered_at >= ${filters.from}::timestamptz and replacement.delivered_at < ${filters.to}::timestamptz
    ), sales_by_product as (
      select shop_product_id_snapshot, shop_product_name_snapshot, external_product_id_snapshot,
        provider_product_name_snapshot, count(*)::int as delivered,
        sum(cost_price_snapshot)::float8 as original_cost,
        count(*) filter (where metadata->>'sourceConfidence' = 'PARTIAL'
          or coalesce((metadata->>'historicalSourceLossPossible')::boolean, false))::int as partial_records
      from sales
      group by shop_product_id_snapshot, shop_product_name_snapshot,
        external_product_id_snapshot, provider_product_name_snapshot
    ), cases_by_product as (
      select shop_product_id_snapshot, max(shop_product_name_snapshot) as shop_product_name_snapshot,
        external_product_id_snapshot, provider_product_name_snapshot,
        count(distinct root_id) filter (where request_kind = 'WARRANTY')::int as warranty_count
      from case_facts
      group by shop_product_id_snapshot, external_product_id_snapshot, provider_product_name_snapshot
    ), replacements_by_product as (
      select shop_product_id_snapshot, max(shop_product_name_snapshot) as shop_product_name_snapshot,
        external_product_id_snapshot, provider_product_name_snapshot,
        count(distinct root_id)::int as replacement_originals,
        sum(cost_price_snapshot)::float8 as replacement_cost
      from replacement_facts
      group by shop_product_id_snapshot, external_product_id_snapshot, provider_product_name_snapshot
    ), product_keys as (
      select shop_product_id_snapshot, shop_product_name_snapshot, external_product_id_snapshot, provider_product_name_snapshot from sales_by_product
      union
      select shop_product_id_snapshot, shop_product_name_snapshot, external_product_id_snapshot, provider_product_name_snapshot from cases_by_product
      union
      select shop_product_id_snapshot, shop_product_name_snapshot, external_product_id_snapshot, provider_product_name_snapshot from replacements_by_product
    )
    select product_key.shop_product_id_snapshot::text as "shopProductId",
      coalesce(product_key.shop_product_name_snapshot, 'Không rõ sản phẩm shop') as "shopProductName",
      product_key.external_product_id_snapshot as "externalProductId",
      coalesce(product_key.provider_product_name_snapshot, 'Không rõ sản phẩm nguồn') as "providerProductName",
      coalesce(sales.delivered, 0)::int as "deliveredOriginals",
      coalesce(case_stats.warranty_count, 0)::int as "warrantyAffectedOriginals",
      coalesce(replacement_stats.replacement_originals, 0)::int as "replacementAffectedOriginals",
      coalesce(case_stats.warranty_count, 0)::float8 / greatest(coalesce(sales.delivered, 0), 1) as "warrantyRate",
      coalesce(replacement_stats.replacement_originals, 0)::float8 / greatest(coalesce(sales.delivered, 0), 1) as "replacementRate",
      coalesce(replacement_stats.replacement_cost, 0)::float8 as "replacementCost",
      coalesce(sales.original_cost, 0)::float8 as "originalCost",
      case when coalesce(sales.delivered, 0) > 0 then
        (coalesce(sales.original_cost, 0) + coalesce(replacement_stats.replacement_cost, 0))::float8 / sales.delivered
        else null end as "effectiveCostPerSale",
      coalesce(sales.partial_records, 0)::int as "partialRecords"
    from product_keys product_key
    left join sales_by_product sales
      on sales.shop_product_id_snapshot is not distinct from product_key.shop_product_id_snapshot
      and sales.external_product_id_snapshot is not distinct from product_key.external_product_id_snapshot
      and sales.provider_product_name_snapshot is not distinct from product_key.provider_product_name_snapshot
    left join cases_by_product case_stats
      on case_stats.shop_product_id_snapshot is not distinct from product_key.shop_product_id_snapshot
      and case_stats.external_product_id_snapshot is not distinct from product_key.external_product_id_snapshot
      and case_stats.provider_product_name_snapshot is not distinct from product_key.provider_product_name_snapshot
    left join replacements_by_product replacement_stats
      on replacement_stats.shop_product_id_snapshot is not distinct from product_key.shop_product_id_snapshot
      and replacement_stats.external_product_id_snapshot is not distinct from product_key.external_product_id_snapshot
      and replacement_stats.provider_product_name_snapshot is not distinct from product_key.provider_product_name_snapshot
    order by "warrantyRate" desc, "deliveredOriginals" desc limit 100
  `,
  );
}

export async function getShopProductQuality(
  filters: WarrantyAnalyticsFilters,
): Promise<ShopProductQualityRow[]> {
  return withDatabaseReadRetry(
    (sql) => sql<ShopProductQualityRow[]>`
    with recursive fulfillment_roots as (
      select id, id as root_id from private.order_fulfillment_records where record_type = 'ORIGINAL'
      union all select child.id, parent.root_id from private.order_fulfillment_records child join fulfillment_roots parent on child.replacement_of_id = parent.id
    ), original_snapshots as (
      select original.* from private.order_fulfillment_records original
      left join private.providers provider on provider.code = original.provider_code_snapshot
      where original.record_type = 'ORIGINAL'
        and (${filters.providerCode}::text is null or original.provider_code_snapshot = ${filters.providerCode})
        and (${filters.providerState} = 'ALL'
          or (${filters.providerState} = 'ACTIVE' and provider.id is not null and provider.archived_at is null)
          or (${filters.providerState} = 'ARCHIVED' and provider.archived_at is not null))
        and (${filters.shopProductId}::uuid is null or original.shop_product_id_snapshot = ${filters.shopProductId}::uuid)
    ), sales as (
      select * from original_snapshots
      where delivered_at >= ${filters.from}::timestamptz and delivered_at < ${filters.to}::timestamptz
    ), case_facts as (
      select support_case.request_kind, roots.root_id, original.shop_product_id_snapshot,
        original.shop_product_name_snapshot, original.provider_code_snapshot, original.provider_name_snapshot
      from private.support_cases support_case
      join fulfillment_roots roots on roots.id = support_case.target_fulfillment_record_id
      join original_snapshots original on original.id = roots.root_id
      where support_case.created_at >= ${filters.from}::timestamptz and support_case.created_at < ${filters.to}::timestamptz
    ), replacement_facts as (
      select replacement.cost_price_snapshot, roots.root_id, original.shop_product_id_snapshot,
        original.shop_product_name_snapshot
      from private.order_fulfillment_records replacement
      join fulfillment_roots roots on roots.id = replacement.id
      join original_snapshots original on original.id = roots.root_id
      where replacement.record_type = 'REPLACEMENT'
        and replacement.delivered_at >= ${filters.from}::timestamptz and replacement.delivered_at < ${filters.to}::timestamptz
    ), provider_issues as (
      select shop_product_id_snapshot, provider_code_snapshot, provider_name_snapshot,
        count(distinct root_id) filter (where request_kind = 'WARRANTY') as issue_count,
        row_number() over (partition by shop_product_id_snapshot
          order by count(distinct root_id) filter (where request_kind = 'WARRANTY') desc) as rank
      from case_facts
      group by shop_product_id_snapshot, provider_code_snapshot, provider_name_snapshot
    ), sales_by_product as (
      select shop_product_id_snapshot, max(shop_product_name_snapshot) as shop_product_name, count(*)::int as delivered
      from sales group by shop_product_id_snapshot
    ), cases_by_product as (
      select shop_product_id_snapshot, max(shop_product_name_snapshot) as shop_product_name,
        count(distinct root_id) filter (where request_kind = 'WARRANTY')::int as warranty_count
      from case_facts group by shop_product_id_snapshot
    ), replacements_by_product as (
      select shop_product_id_snapshot, max(shop_product_name_snapshot) as shop_product_name,
        count(distinct root_id)::int as replacement_originals,
        sum(cost_price_snapshot)::float8 as replacement_cost
      from replacement_facts group by shop_product_id_snapshot
    ), product_keys as (
      select shop_product_id_snapshot, shop_product_name from sales_by_product
      union select shop_product_id_snapshot, shop_product_name from cases_by_product
      union select shop_product_id_snapshot, shop_product_name from replacements_by_product
    )
    select product_key.shop_product_id_snapshot::text as "shopProductId",
      coalesce(product_key.shop_product_name, 'Không rõ sản phẩm shop') as "shopProductName",
      coalesce(sales.delivered, 0)::int as "deliveredOriginals",
      coalesce(case_stats.warranty_count, 0)::int as "warrantyAffectedOriginals",
      coalesce(replacement_stats.replacement_originals, 0)::int as "replacementAffectedOriginals",
      coalesce(case_stats.warranty_count, 0)::float8 / greatest(coalesce(sales.delivered, 0), 1) as "warrantyRate",
      coalesce(replacement_stats.replacement_originals, 0)::float8 / greatest(coalesce(sales.delivered, 0), 1) as "replacementRate",
      coalesce(replacement_stats.replacement_cost, 0)::float8 as "replacementCost",
      max(provider_issues.provider_code_snapshot) filter (where provider_issues.rank = 1 and provider_issues.issue_count > 0) as "highestIssueProviderCode",
      max(provider_issues.provider_name_snapshot) filter (where provider_issues.rank = 1 and provider_issues.issue_count > 0) as "highestIssueProviderName"
    from product_keys product_key
    left join sales_by_product sales
      on sales.shop_product_id_snapshot is not distinct from product_key.shop_product_id_snapshot
    left join cases_by_product case_stats
      on case_stats.shop_product_id_snapshot is not distinct from product_key.shop_product_id_snapshot
    left join replacements_by_product replacement_stats
      on replacement_stats.shop_product_id_snapshot is not distinct from product_key.shop_product_id_snapshot
    left join provider_issues
      on provider_issues.shop_product_id_snapshot is not distinct from product_key.shop_product_id_snapshot
      and provider_issues.rank = 1
    group by product_key.shop_product_id_snapshot, product_key.shop_product_name, sales.delivered,
      case_stats.warranty_count, replacement_stats.replacement_originals, replacement_stats.replacement_cost
    order by "warrantyRate" desc, "deliveredOriginals" desc limit 100
  `,
  );
}

export async function getShopProductSourceComparison(
  filters: WarrantyAnalyticsFilters,
): Promise<ShopProductSourceComparison[]> {
  if (!filters.shopProductId) return [];
  const rows = await getProviderQualityStats(filters);
  const current = await withDatabaseReadRetry(
    (sql) => sql<Array<{ provider_code: string | null }>>`
    select provider.code as provider_code from public.shop_products shop_product
    left join private.provider_products provider_product on provider_product.id = shop_product.provider_product_id
    left join private.providers provider on provider.id = provider_product.provider_id
    where shop_product.id = ${filters.shopProductId}::uuid limit 1
  `,
  );
  return rows.map((row) => ({
    ...row,
    qualityLabel: "INSUFFICIENT_DATA",
    qualityReasons: [],
    currentProvider: row.providerCode === current[0]?.provider_code,
  }));
}
