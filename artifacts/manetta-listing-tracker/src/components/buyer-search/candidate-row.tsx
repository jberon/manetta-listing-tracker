import { useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  ExternalLink,
  FileCheck2,
  ImageOff,
} from "lucide-react";
import { formatDistanceToNow } from "date-fns";

import type {
  BuyerResearchLead,
  BuyerResearchSource,
  BuyerSearchResultRow,
} from "@/hooks/use-buyer-searches";
import type { BuyerSearchCriteria } from "@shared/schema";
import { evaluateBuyerFit } from "@/lib/buyer-fit-score";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";
import {
  DueDiligenceChecklist,
  EvidenceVerification,
  selectResidentialDevelopmentEvidence,
} from "@/components/buyer-search/candidate-detail-controls";

type DecisionKind = "concern" | "question" | "strength";

function formatCurrency(value: number | null) {
  if (value == null) return "Price unverified · not disclosed";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

function safeExternalUrl(value?: string | null) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

function isAdministrativeWardLabel(value?: string | null) {
  return Boolean(value && /^\s*(?:\d+(?:st|nd|rd|th)\s+ward|ward\s+\d+)\s*$/i.test(value));
}

function textFromHtml(value: unknown) {
  return typeof value === "string"
    ? value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()
    : "";
}

function evidenceNumber(value: unknown, suffix = "") {
  return typeof value === "number" && Number.isFinite(value)
    ? `${value.toLocaleString()}${suffix}`
    : "Not listed";
}

function acquisitionValue(
  value: unknown,
  loginRequiredFields: string[],
  aliases: string[] = [],
) {
  if (value !== undefined && value !== null && String(value).trim()) return String(value);
  const restricted = loginRequiredFields.some(field => {
    const normalized = field.toLowerCase();
    return aliases.some(alias => normalized.includes(alias.toLowerCase()));
  });
  return restricted ? "Login required" : "Not listed";
}

function observedDate(value?: string) {
  if (!value) return undefined;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toLocaleDateString();
}

function researchString(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function researchSources(value: unknown): BuyerResearchSource[] {
  const entries = Array.isArray(value)
    ? value
    : value && typeof value === "object"
      ? Object.entries(value as Record<string, unknown>).flatMap(([label, source]) =>
        source && typeof source === "object" && !Array.isArray(source)
          ? [{ label, ...(source as Record<string, unknown>) }]
          : [{ label, source }],
      )
      : [];
  return entries.flatMap(item => {
    if (!item || typeof item !== "object") return [];
    const source = item as Record<string, unknown>;
    const urlCandidate = source.url || source.sourceUrl || source.href ||
      (typeof source.source === "string" && /^https?:\/\//i.test(source.source) ? source.source : undefined);
    const url = researchString(urlCandidate);
    const label = researchString(source.label || source.title || source.name);
    const provider = researchString(source.source || source.provider);
    const type = researchString(source.type || source.kind);
    const accessStatus = researchString(source.accessStatus || source.access);
    const observedAt = researchString(source.observedAt || source.lastResearchedAt);
    const note = researchString(source.note || source.description);
    return url || label || provider || note
      ? [{ label, source: provider, url, type, accessStatus, observedAt, note }]
      : [];
  });
}

export function CandidateRow({
  data,
  criteria,
  rank,
  searchId,
}: {
  data: BuyerSearchResultRow;
  criteria: BuyerSearchCriteria;
  rank: number;
  searchId: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [verificationOpen, setVerificationOpen] = useState(false);
  const [checklistOpen, setChecklistOpen] = useState(false);
  const { candidate, result, evidence, dueDiligence } = data;
  const fit = evaluateBuyerFit(data, criteria);
  const acquisition = candidate.acquisitionDetails;
  const [thumbnailFailed, setThumbnailFailed] = useState(false);
  const isStrong = !fit.excluded && (fit.grade === "A" || fit.grade === "B");
  const isPossible = !fit.excluded && fit.grade === "C";
  const accent = fit.excluded ? "bg-rose-500" : isStrong ? "bg-emerald-500" : isPossible ? "bg-sky-500" : "bg-amber-500";
  const badge = fit.excluded
    ? "border-rose-500/25 bg-rose-500/10 text-rose-700 dark:text-rose-300"
    : isStrong
      ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
    : isPossible
      ? "border-sky-500/25 bg-sky-500/10 text-sky-700 dark:text-sky-300"
      : "border-amber-500/25 bg-amber-500/10 text-amber-800 dark:text-amber-300";
  const recommendation = fit.excluded
    ? "Excluded under the current buyer criteria."
    : fit.residentialReview
      ? "Requires residential-use review before treating this as an ordinary fit."
    : isStrong
    ? "Keep this property on the active shortlist."
    : isPossible
      ? "Confirm the key questions before moving forward."
      : "Resolve the main constraint before spending more time.";
  const industrialEvaluation = result.evaluations.find(item => item.requirement === "industrialSuitability");
  const industrialSignal = industrialEvaluation?.detail;
  const industrialEvidence = industrialEvaluation?.evidence && typeof industrialEvaluation.evidence === "object"
    ? industrialEvaluation.evidence as { confidence?: string; source?: string }
    : undefined;
  const zoningEvaluation = result.evaluations.find(item => item.requirement === "businessZoningCompatibility");
  const zoning = zoningEvaluation?.evidence && typeof zoningEvaluation.evidence === "object"
    ? zoningEvaluation.evidence as {
        compatibility?: string;
        designation?: string;
        source?: string;
        sourceUrl?: string;
        confidence?: string;
        ambiguous?: boolean;
        observedAt?: string;
        residentialDevelopmentWarning?: string;
      }
    : undefined;
  const zoningSummary = zoning?.designation
    ? `${isAdministrativeWardLabel(zoning.designation) ? "Administrative label" : zoning.designation} · ${isAdministrativeWardLabel(zoning.designation) ? "district unconfirmed" : zoning.ambiguous ? "map ambiguous" : zoning.compatibility === "unknown" ? "use unconfirmed" : zoning.compatibility || "use unconfirmed"}`
    : zoning?.compatibility || "zoning unknown";
  const zoningSourceUrl = safeExternalUrl(zoning?.sourceUrl);
  const zoningHistory = evidence
    .filter(item => item.field === "zoning" && item.value && typeof item.value === "object")
    .map(item => ({
      id: item.id,
      status: String((item.value as { compatibility?: unknown }).compatibility || item.status),
      source: item.source || "Unidentified source",
      observedAt: item.observedAt,
    }));
  const zoningHistoryStatuses = new Set(zoningHistory.map(item => item.status));
  const hasZoningConflict = zoningHistoryStatuses.size > 1 &&
    (zoningHistoryStatuses.has("permitted") || zoningHistoryStatuses.has("incompatible"));
  const siteProgram = result.evaluations.find(item => item.requirement === "completeSiteProgram");
  const residentialEvidence = selectResidentialDevelopmentEvidence(evidence);
  const residentialValue = residentialEvidence?.value && typeof residentialEvidence.value === "object"
    ? residentialEvidence.value as { claim?: unknown; authoritative?: unknown }
    : undefined;
  const residentialSourceUrl = residentialEvidence?.value && typeof residentialEvidence.value === "object" &&
    typeof (residentialEvidence.value as { sourceUrl?: unknown }).sourceUrl === "string"
    ? safeExternalUrl((residentialEvidence.value as { sourceUrl: string }).sourceUrl)
    : undefined;
  const providerEvidence = candidate.providerEvidence && typeof candidate.providerEvidence === "object"
    ? candidate.providerEvidence as {
        provider?: string;
        detailStatus?: string;
        detailError?: string;
        factConflicts?: Array<{ field?: string; searchValue?: unknown; detailValue?: unknown }>;
        sourceUrl?: string;
        searchSummary?: Record<string, unknown>;
        detail?: Record<string, unknown>;
        researchLead?: BuyerResearchLead;
        researchEvidence?: {
          researchLead?: BuyerResearchLead;
          sources?: BuyerResearchSource[] | Record<string, unknown>;
          sourceLinks?: BuyerResearchSource[] | Record<string, unknown>;
          sourceType?: string;
          sourceAuthority?: string;
          source?: string;
          researchStatus?: string;
          accessStatus?: string;
          unansweredDiligence?: string[];
          lastResearchedAt?: string;
          sourceUrl?: string;
        };
        sources?: BuyerResearchSource[] | Record<string, unknown>;
        sourceLinks?: BuyerResearchSource[] | Record<string, unknown>;
        sourceType?: string;
        sourceAuthority?: string;
        source?: string;
        researchStatus?: string;
        accessStatus?: string;
        unansweredDiligence?: string[];
        lastResearchedAt?: string;
      }
    : undefined;
  const crexiSummary = providerEvidence?.searchSummary;
  const crexiDetail = providerEvidence?.detail;
  const detailStatus = providerEvidence?.detailStatus;
  const researchEvidence = providerEvidence?.researchEvidence;
  const providerLabel = providerEvidence?.provider === "parse-cbre"
    ? "CBRE"
    : providerEvidence?.provider === "parse-crexi"
      ? "Crexi"
      : providerEvidence?.provider === "researched-loopnet" || providerEvidence?.provider === "loopnet"
        ? "LoopNet"
        : providerEvidence?.provider === "researched-njmls" || providerEvidence?.provider === "njmls"
          ? "NJMLS"
        : providerEvidence?.provider === "research"
          ? providerEvidence?.source ||
            researchEvidence?.sourceType ||
            researchEvidence?.sourceAuthority ||
            "Research"
          : providerEvidence?.provider || candidate.source || "Commercial source";
  const hasProviderDetails = providerEvidence?.provider === "parse-crexi" || providerEvidence?.provider === "parse-cbre";
  const researchLead = providerEvidence?.researchLead || researchEvidence?.researchLead;
  const researchSourceLinks = researchSources(
    providerEvidence?.sources ||
    providerEvidence?.sourceLinks ||
    researchEvidence?.sources ||
    researchEvidence?.sourceLinks,
  );
  if (
    researchSourceLinks.length === 0 &&
    (providerEvidence?.provider === "research" ||
      providerEvidence?.provider === "researched-loopnet" ||
      providerEvidence?.provider === "researched-njmls" ||
      providerEvidence?.provider === "loopnet" ||
      providerEvidence?.provider === "njmls") &&
    (providerEvidence?.sourceUrl || researchEvidence?.sourceUrl)
  ) {
    researchSourceLinks.push({
      label: `${providerLabel} listing`,
      url: providerEvidence.sourceUrl || researchEvidence?.sourceUrl,
    });
  }
  const researchAccessStatus = researchString(
    providerEvidence?.accessStatus ||
    researchEvidence?.accessStatus ||
    researchLead?.accessStatus,
  );
  const researchStatus = researchString(
    providerEvidence?.researchStatus ||
    researchEvidence?.researchStatus ||
    researchLead?.status,
  );
  const unansweredDiligence = (
    providerEvidence?.unansweredDiligence ||
    researchEvidence?.unansweredDiligence ||
    []
  )
    .map(researchString)
    .filter((item): item is string => Boolean(item));
  const hasResearchDetails = Boolean(
    providerEvidence?.provider === "research" ||
    providerEvidence?.provider === "researched-loopnet" ||
    providerEvidence?.provider === "researched-njmls" ||
    providerEvidence?.provider === "loopnet" ||
    providerEvidence?.provider === "njmls" ||
    researchLead ||
    researchSourceLinks.length ||
    researchAccessStatus ||
    researchStatus ||
    unansweredDiligence.length ||
    researchEvidence ||
    providerEvidence?.sourceType ||
    providerEvidence?.sourceAuthority
  );
  const factConflicts = providerEvidence?.factConflicts || [];
  const detailSourceUrl = safeExternalUrl(
    providerEvidence?.sourceUrl ||
    researchEvidence?.sourceUrl ||
    candidate.listingUrl,
  );
  const safeListingUrl = safeExternalUrl(candidate.listingUrl);
  const safeThumbnailUrl = safeExternalUrl(acquisition?.thumbnailUrl);
  const safeBrokerageWebsite = safeExternalUrl(acquisition?.brokerageWebsite);
  const loginRequiredFields = Array.isArray(crexiDetail?.loginRequiredFields)
    ? crexiDetail.loginRequiredFields.filter((item): item is string => typeof item === "string")
    : [];
  const acquisitionLoginFields = acquisition?.loginRequiredFields || loginRequiredFields;
  const marketingDescription = textFromHtml(crexiDetail?.marketingDescription || providerEvidence?.searchSummary?.description);
  const brokerNames = (Array.isArray(crexiDetail?.brokers)
    ? crexiDetail.brokers
    : Array.isArray(crexiSummary?.brokers) ? crexiSummary.brokers : []
  ).map(item => typeof item === "string"
    ? item
    : item && typeof item === "object" && typeof (item as { name?: unknown }).name === "string"
      ? (item as { name: string }).name
      : "")
    .filter((item): item is string => Boolean(item.trim()));
  const decisiveReason = !fit.excluded && fit.residentialWarning
    ? fit.residentialWarning
    : fit.excluded && fit.exclusionReasons[0]
    ? `Excluded: ${fit.exclusionReasons[0]}`
    : criteria.businessUseRequired && zoningEvaluation?.detail
    ? zoningEvaluation.detail
    : criteria.usePreference === "industrial-first" && industrialSignal
    ? industrialSignal
    : fit.concerns[0] || fit.questions[0] || fit.strengths[0] || fit.summary;
  const verifiedCount = dueDiligence.filter(item => item.status === "verified").length;
  const detailsId = `candidate-details-${candidate.id}`;
  const verificationId = `candidate-verification-${candidate.id}`;
  const checklistId = `candidate-checklist-${candidate.id}`;

  return (
    <Collapsible
      open={isOpen}
      onOpenChange={setIsOpen}
      className="group w-full border-b border-border bg-background last:border-0"
    >
      <div
        className="relative flex cursor-pointer items-stretch transition-colors hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        onClick={() => setIsOpen(current => !current)}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            setIsOpen(current => !current);
          }
        }}
        role="button"
        tabIndex={0}
        aria-expanded={isOpen}
        aria-controls={detailsId}
        aria-label={`${isOpen ? "Collapse" : "Review"} ${candidate.address}`}
      >
        <div className={`w-1 shrink-0 ${accent}`} aria-hidden="true" />
        <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-2 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center sm:px-5">
          <div className="col-span-2 min-w-0 sm:col-span-1 sm:col-start-1 sm:row-start-1">
            <div className="flex min-w-0 items-baseline gap-2">
              <span className="shrink-0 text-[11px] font-semibold tabular-nums text-muted-foreground">
                #{rank}
              </span>
              <h4 className="truncate text-[15px] font-semibold text-foreground">
                {candidate.address}
              </h4>
              <span className="hidden shrink-0 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground sm:inline">
                 {candidate.source === "cbre" ? "CBRE" : candidate.source}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted-foreground">
              <span className="font-semibold text-foreground">{formatCurrency(candidate.askingPrice)}</span>
              <span aria-hidden="true">·</span>
              <span>{result.drivingMiles == null ? "Route not confirmed" : `${result.drivingMiles.toFixed(1)} road mi`}</span>
              <span className="hidden sm:inline" aria-hidden="true">·</span>
              <span className="hidden capitalize sm:inline">{candidate.normalizedClass || "Type not listed"}</span>
              <span aria-hidden="true">·</span>
               <span className="font-medium text-foreground" data-testid={`text-zoning-summary-${candidate.id}`}>{zoningSummary}</span>
            </div>
            <p className="mt-2 line-clamp-2 text-xs leading-5 text-muted-foreground sm:line-clamp-1">
              <span className="font-medium text-foreground">Why: </span>
              {decisiveReason}
            </p>
          </div>

          <span className={`col-start-1 row-start-2 h-fit justify-self-start rounded-full border px-2.5 py-1 text-[11px] font-semibold sm:col-start-2 sm:row-start-1 sm:text-xs ${badge}`}>
            Grade {fit.grade} · {fit.label}
          </span>

          <div className="col-start-2 row-start-2 flex items-center justify-end gap-1 text-xs font-semibold text-foreground sm:col-start-3 sm:row-start-1">
            <span>{isOpen ? "Close" : "Review"}</span>
            <ChevronRight
              className={`h-4 w-4 transition-transform duration-200 ${isOpen ? "rotate-90" : ""}`}
              aria-hidden="true"
            />
          </div>
        </div>
      </div>

      <CollapsibleContent id={detailsId}>
        <div className="border-t border-border/60 bg-muted/10 px-4 pb-6 pt-5 sm:px-8 sm:pb-8">
          <div className="mx-auto max-w-5xl space-y-6">
            <div className="flex flex-col gap-4 border-b border-border/60 pb-5 sm:flex-row sm:items-start sm:justify-between">
              <div className="max-w-2xl">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                  Recommendation
                </p>
                <h4 className="mt-1 text-lg font-semibold tracking-tight text-foreground">
                  {recommendation}
                </h4>
                <p className="mt-1.5 text-sm leading-6 text-muted-foreground">
                  {fit.summary} Feasibility score: {fit.score}/100.
                </p>
              </div>
              {safeListingUrl && (
                <Button asChild size="sm" className="w-full gap-2 sm:w-auto">
                  <a href={safeListingUrl} target="_blank" rel="noopener noreferrer">
                    View listing
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                </Button>
              )}
            </div>

            <div>
              <h5 className="text-sm font-semibold text-foreground">Decision facts</h5>
              <div className="mt-3 grid grid-cols-2 gap-x-5 gap-y-4 rounded-lg border border-border bg-background p-4 sm:grid-cols-3 lg:grid-cols-6">
                 <Fact label="Purchase price" value={formatCurrency(candidate.askingPrice)} />
                <Fact label="Road distance" value={result.drivingMiles == null ? "Confirm route" : `${result.drivingMiles.toFixed(1)} miles`} />
                <Fact label="Property type" value={candidate.normalizedClass || "Not listed"} />
                <Fact label="Building" value={candidate.buildingSqft == null ? "Not listed" : `${candidate.buildingSqft.toLocaleString()} sqft`} />
                <Fact label="Lot" value={candidate.lotSqft == null ? "Not listed" : `${candidate.lotSqft.toLocaleString()} sqft`} />
                <Fact label="Parking" value={candidate.parking == null ? "Not listed" : `${candidate.parking} spaces`} />
                <Fact
                  label="Zoning"
                  value={isAdministrativeWardLabel(zoning?.designation || candidate.zoning)
                    ? `Administrative label (${zoning?.designation || candidate.zoning}); district unconfirmed`
                    : zoning?.designation || candidate.zoning || "Unconfirmed"}
                />
              </div>
               {hasProviderDetails && (
                 <div className="mt-3 rounded-lg border border-border bg-background p-4">
                   <div className="flex flex-wrap items-center justify-between gap-2">
                      <h6 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{providerLabel} source details</h6>
                     <span className={`rounded-full px-2 py-1 text-[10px] font-semibold uppercase tracking-wider ${
                       detailStatus === "fetched"
                         ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                         : detailStatus === "error"
                           ? "bg-amber-500/10 text-amber-800 dark:text-amber-300"
                           : "bg-muted text-muted-foreground"
                     }`}>
                       {detailStatus === "fetched" ? "Detail verified from source" : detailStatus === "error" ? "Detail unavailable" : "Search summary only"}
                     </span>
                   </div>
                   <div className="mt-3 grid grid-cols-2 gap-x-5 gap-y-4 sm:grid-cols-3 lg:grid-cols-6">
                     <Fact label="Price / sqft" value={evidenceNumber(crexiDetail?.pricePerSqft || providerEvidence.searchSummary?.pricePerSqft, " / sqft")} />
                     <Fact label="Price / acre" value={evidenceNumber(crexiDetail?.pricePerAcre || providerEvidence.searchSummary?.pricePerAcre, " / acre")} />
                     <Fact label="Cap rate" value={evidenceNumber(crexiDetail?.capRate || providerEvidence.searchSummary?.capRate, "%")} />
                     <Fact label="NOI" value={evidenceNumber(crexiDetail?.noi || providerEvidence.searchSummary?.noi)} />
                     <Fact label="Stories" value={evidenceNumber(crexiDetail?.stories || providerEvidence.searchSummary?.stories)} />
                     <Fact label="Year built" value={evidenceNumber(crexiDetail?.yearBuilt || providerEvidence.searchSummary?.yearBuilt)} />
                     <Fact label="Net rentable" value={evidenceNumber(crexiDetail?.netRentableSqft, " sqft")} />
                     <Fact label="Loading docks" value={evidenceNumber(crexiDetail?.loadingDocks)} />
                     <Fact label="Ceiling height" value={typeof crexiDetail?.ceilingHeight === "string" ? crexiDetail.ceilingHeight : "Not listed"} />
                     <Fact label="Tenancy" value={typeof crexiDetail?.tenancy === "string" ? crexiDetail.tenancy : "Not listed"} />
                     <Fact label="Subtype" value={Array.isArray(crexiDetail?.subTypes) ? crexiDetail.subTypes.join(", ") || "Not listed" : "Not listed"} />
                     <Fact label="Parcel" value={Array.isArray(crexiDetail?.parcelNumbers) ? crexiDetail.parcelNumbers.join(", ") || "Not listed" : candidate.parcelId || "Not listed"} />
                     <Fact label="Broker" value={brokerNames.join(", ") || "Not listed"} />
                   </div>
                    {acquisition && (
                      <div className="mt-4 rounded-lg border border-border/80 bg-muted/10 p-3">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                          {safeThumbnailUrl && (
                            thumbnailFailed ? (
                              <div
                                className="flex h-20 w-28 shrink-0 items-center justify-center rounded-md border border-dashed border-border bg-background text-muted-foreground"
                                role="img"
                                aria-label="Listing thumbnail unavailable"
                              >
                                <ImageOff className="h-5 w-5" aria-hidden="true" />
                              </div>
                            ) : (
                              <img
                                src={safeThumbnailUrl}
                                alt={`Listing thumbnail for ${candidate.address}`}
                                loading="lazy"
                                decoding="async"
                                className="h-20 w-28 shrink-0 rounded-md border border-border object-cover"
                                onError={() => setThumbnailFailed(true)}
                              />
                            )
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <h6 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Acquisition details</h6>
                              <span className="text-[11px] text-muted-foreground">
                                 {acquisition.sourceAuthority === "property_detail"
                                   ? `${providerLabel} property detail`
                                   : acquisition.sourceAuthority === "search_summary"
                                     ? `${providerLabel} search summary`
                                    : "Saved listing record"}
                                {observedDate(acquisition.observedAt) ? ` · observed ${observedDate(acquisition.observedAt)}` : ""}
                              </span>
                            </div>
                            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                              <AcquisitionGroup title="Property + occupancy">
                                <Fact label="Occupancy" value={acquisitionValue(
                                  typeof acquisition.occupancy === "number" ? `${acquisition.occupancy}%` : acquisition.occupancy,
                                  acquisitionLoginFields,
                                  ["occupancy"],
                                )} />
                                <Fact label="Tenancy" value={acquisitionValue(acquisition.tenancy, acquisitionLoginFields, ["tenancy"])} />
                                <Fact label="Building class" value={acquisitionValue(acquisition.buildingClass, acquisitionLoginFields, ["building class", "class"])} />
                                <Fact label="Buildings" value={acquisitionValue(acquisition.buildingsCount, acquisitionLoginFields, ["building", "buildings"])} />
                              </AcquisitionGroup>
                              <AcquisitionGroup title="Access + operations">
                                <Fact label="Loading docks" value={acquisitionValue(acquisition.loadingDocks, acquisitionLoginFields, ["loading", "dock"])} />
                                <Fact label="Dock-high doors" value={acquisitionValue(acquisition.dockHighDoors, acquisitionLoginFields, ["dock high", "loading door"])} />
                                 <Fact label="External parking" value={acquisitionValue(acquisition.parkingExternalSpaces, acquisitionLoginFields, ["parking"])} />
                                 <Fact label="Internal parking" value={acquisitionValue(acquisition.parkingInternalSpaces, acquisitionLoginFields, ["parking"])} />
                                 <Fact label="Parking ratio" value={acquisitionValue(acquisition.parkingRatio, acquisitionLoginFields, ["parking"])} />
                                <Fact label="Ownership" value={acquisitionValue(acquisition.ownership, acquisitionLoginFields, ["ownership"])} />
                                <Fact label="Ground lease" value={acquisitionValue(acquisition.groundLease, acquisitionLoginFields, ["ground lease"])} />
                              </AcquisitionGroup>
                              <AcquisitionGroup title="Sale terms">
                                <Fact label="Sale deadline" value={acquisitionValue(acquisition.saleDeadline, acquisitionLoginFields, ["sale", "offer"])} />
                                <Fact label="Auction deadline" value={acquisitionValue(acquisition.auctionDeadline, acquisitionLoginFields, ["auction", "bid"])} />
                                <Fact label="Year built" value={acquisitionValue(acquisition.yearBuilt, acquisitionLoginFields, ["year built"])} />
                                <Fact label="Year renovated" value={acquisitionValue(acquisition.yearRenovated, acquisitionLoginFields, ["renovat"])} />
                              </AcquisitionGroup>
                              <AcquisitionGroup title="Broker">
                                <Fact label="Broker names" value={acquisition.brokerNames.join(", ") || acquisitionValue(undefined, acquisitionLoginFields, ["broker"])} />
                                <Fact label="Brokerage" value={acquisitionValue(acquisition.brokerageName, acquisitionLoginFields, ["brokerage"])} />
                                <Fact label="Licenses" value={acquisition.brokerLicenses.join(", ") || acquisitionValue(undefined, acquisitionLoginFields, ["license"])} />
                                {safeBrokerageWebsite ? (
                                  <a href={safeBrokerageWebsite} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-foreground underline underline-offset-2">
                                    Brokerage website <ExternalLink className="h-3 w-3" aria-hidden="true" />
                                  </a>
                                ) : (
                                  <Fact label="Brokerage website" value={acquisitionValue(undefined, acquisitionLoginFields, ["brokerage website", "website"])} />
                                )}
                              </AcquisitionGroup>
                            </div>
                            {(acquisition.documentFlags.hasOm || acquisition.documentFlags.hasFlyer || acquisition.documentFlags.hasVideo || acquisition.documentFlags.hasVirtualTour) && (
                              <p className="mt-3 text-xs text-muted-foreground">
                                Available documents: {[
                                  acquisition.documentFlags.hasOm ? "offering memorandum" : "",
                                  acquisition.documentFlags.hasFlyer ? "flyer" : "",
                                  acquisition.documentFlags.hasVideo ? "video" : "",
                                  acquisition.documentFlags.hasVirtualTour ? "virtual tour" : "",
                                ].filter(Boolean).join(", ")}. Availability does not create a document URL.
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                   {detailStatus === "error" && providerEvidence.detailError && (
                     <p className="mt-3 text-xs leading-5 text-muted-foreground">
                       <span className="font-semibold text-foreground">Detail warning: </span>{providerEvidence.detailError}
                     </p>
                   )}
                   {factConflicts.length > 0 && (
                     <p className="mt-3 rounded-md border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs leading-5 text-muted-foreground">
                       <span className="font-semibold text-foreground">Conflicting source facts retained: </span>
                       {factConflicts.map(conflict =>
                         `${conflict.field || "fact"} (${String(conflict.searchValue)} vs ${String(conflict.detailValue)})`,
                       ).join(" · ")}. Confirm the current source record before relying on the value.
                     </p>
                   )}
                   {loginRequiredFields.length > 0 && (
                     <p className="mt-3 rounded-md border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs leading-5 text-muted-foreground">
                        <span className="font-semibold text-foreground">{providerLabel} login required for: </span>
                       {loginRequiredFields.join(", ")}. These fields remain unverified.
                     </p>
                   )}
                    {(crexiDetail?.hasOm === true || crexiSummary?.hasOm === true || crexiDetail?.hasFlyer === true || crexiSummary?.hasFlyer === true) && (
                     <p className="mt-3 text-xs text-muted-foreground">
                        Available from {providerLabel}: {[crexiDetail?.hasOm === true || crexiSummary?.hasOm === true ? "offering memorandum" : "", crexiDetail?.hasFlyer === true || crexiSummary?.hasFlyer === true ? "flyer" : ""].filter(Boolean).join(" and ")}. Availability does not create a document URL.
                     </p>
                    )}
                   {marketingDescription && (
                     <p className="mt-3 line-clamp-3 text-xs leading-5 text-muted-foreground">
                       <span className="font-semibold text-foreground">Marketing description: </span>{marketingDescription}
                     </p>
                   )}
                   {detailSourceUrl && (
                     <a href={detailSourceUrl} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-foreground underline underline-offset-2">
                        Open canonical {providerLabel} listing <ExternalLink className="h-3 w-3" aria-hidden="true" />
                     </a>
                   )}
                 </div>
               )}
                {hasResearchDetails && (
                  <div className="mt-3 rounded-lg border border-sky-500/25 bg-sky-500/5 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h6 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Research source evidence
                      </h6>
                      <span className="rounded-full bg-sky-500/10 px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                        {researchStatus || "Research lead"}
                      </span>
                    </div>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <Fact label="Source" value={providerLabel} />
                      <Fact label="Access" value={researchAccessStatus || "Public source; access not verified"} />
                      <Fact
                        label="Evidence type"
                        value={
                          providerEvidence?.sourceType ||
                          researchEvidence?.sourceType ||
                          providerEvidence?.sourceAuthority ||
                          researchEvidence?.sourceAuthority ||
                          "Research record"
                        }
                      />
                      <Fact
                        label="Observed"
                        value={observedDate(
                          researchLead?.observedAt ||
                          researchLead?.lastResearchedAt ||
                          providerEvidence?.lastResearchedAt ||
                          researchEvidence?.lastResearchedAt,
                        ) || "Date not listed"}
                      />
                    </div>
                    {(researchLead?.title || researchLead?.summary || researchLead?.notes) && (
                      <div className="mt-3 rounded-md border border-border/70 bg-background/70 p-3 text-xs leading-5 text-muted-foreground">
                        {researchLead.title && (
                          <p className="font-semibold text-foreground">{researchLead.title}</p>
                        )}
                        {researchLead.summary && <p className={researchLead.title ? "mt-1" : ""}>{researchLead.summary}</p>}
                        {researchLead.notes && <p className="mt-1">{researchLead.notes}</p>}
                        {researchLead.confidence && (
                          <p className="mt-2 text-[11px]">
                            <span className="font-semibold text-foreground">Confidence: </span>{researchLead.confidence}
                          </p>
                        )}
                      </div>
                    )}
                    {researchSourceLinks.length > 0 && (
                      <div className="mt-3">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Sources</p>
                        <ul className="mt-2 space-y-1.5">
                          {researchSourceLinks.map((source, index) => {
                            const sourceUrl = safeExternalUrl(source.url);
                            const label = source.label || source.source || source.type || `Source ${index + 1}`;
                            return (
                              <li key={`${label}-${source.url || index}`} className="text-xs leading-5 text-muted-foreground">
                                {sourceUrl ? (
                                  <a
                                    href={sourceUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-2"
                                  >
                                    {label}
                                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                                  </a>
                                ) : (
                                  <span className="font-medium text-foreground">{label}</span>
                                )}
                                {source.source && source.source !== label ? ` · ${source.source}` : ""}
                                {source.accessStatus ? ` · ${source.accessStatus}` : ""}
                                {source.note ? ` — ${source.note}` : ""}
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    )}
                    {unansweredDiligence.length > 0 && (
                      <div className="mt-3 rounded-md border border-amber-500/30 bg-amber-500/5 p-3">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                          Unanswered diligence
                        </p>
                        <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs leading-5 text-muted-foreground">
                          {unansweredDiligence.map((item, index) => <li key={`${item}-${index}`}>{item}</li>)}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <p className="rounded-md border border-border bg-background px-3 py-2 text-xs leading-5 text-muted-foreground">
                  <span className="font-semibold text-foreground">Intended-use compatibility: </span>{zoningEvaluation?.detail || "Unconfirmed."}
                   {zoning?.source && <span> Source: {zoningSourceUrl ? (
                     <a
                       href={zoningSourceUrl}
                       target="_blank"
                       rel="noopener noreferrer"
                       className="font-medium text-foreground underline underline-offset-2"
                       data-testid={`link-zoning-source-${candidate.id}`}
                     >
                       {zoning.source}
                     </a>
                   ) : zoning.source}{zoning.confidence ? ` · ${zoning.confidence} confidence` : ""}{zoning.observedAt ? ` · ${new Date(zoning.observedAt).toLocaleDateString()}` : ""}.</span>}
                </p>
                <p className="rounded-md border border-border bg-background px-3 py-2 text-xs leading-5 text-muted-foreground">
                  <span className="font-semibold text-foreground">Building + parking capacity: </span>{siteProgram?.detail || "Not screened."}
                </p>
              </div>
              {residentialValue && (
                <p className="mt-3 rounded-md border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs leading-5 text-muted-foreground">
                  <span className="font-semibold text-foreground">Residential-development signal: </span>
                  {String(residentialValue.claim || "unresolved")} · {
                    residentialValue.authoritative === true
                      ? "official record"
                      : "non-authoritative research"
                  }. This is a conflict to investigate, not proof of contractor-use prohibition or permission.
                  {residentialEvidence?.source && <> Source: {residentialEvidence.source}.</>}
                  {residentialEvidence?.observedAt && <> Observed {new Date(residentialEvidence.observedAt).toLocaleDateString()}.</>}
                  {residentialSourceUrl && (
                    <> <a href={residentialSourceUrl} target="_blank" rel="noopener noreferrer" className="font-medium text-foreground underline underline-offset-2">Open source</a>.</>
                  )}
                </p>
              )}
              {fit.residentialReview && !residentialValue && (
                <p className="mt-3 rounded-md border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs leading-5 text-muted-foreground">
                  <span className="font-semibold text-foreground">Residential-use review: </span>
                  {fit.residentialWarning}
                </p>
              )}
              {hasZoningConflict && (
                <p className="mt-3 rounded-md border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs leading-5 text-muted-foreground">
                  <span className="font-semibold text-foreground">Conflicting zoning evidence retained: </span>
                  {zoningHistory.map(item => `${item.status} (${item.source}, ${new Date(item.observedAt).toLocaleDateString()})`).join(" · ")}.
                  The conflict remains unresolved; confirm the stronger source for this parcel.
                </p>
              )}
              {criteria.usePreference === "industrial-first" && !criteria.businessUseRequired && (
                <p className="mt-3 rounded-md border border-border bg-background px-3 py-2 text-xs text-muted-foreground">
                  <span className="font-semibold text-foreground">Industrial signal: </span>
                  {industrialSignal || "No provider zoning or land-use evidence establishes industrial suitability."}
                  {industrialEvidence?.source && (
                    <span> ({industrialEvidence.confidence || "low"} confidence · {industrialEvidence.source})</span>
                  )}
                </p>
              )}
              <p className="mt-2 text-[11px] text-muted-foreground">
                Source updated {candidate.freshnessAt
                  ? formatDistanceToNow(new Date(candidate.freshnessAt), { addSuffix: true })
                  : "at an unknown time"}.
              </p>
            </div>

            <div className="grid gap-5 lg:grid-cols-3">
              <DecisionSection title="What works" items={fit.strengths} kind="strength" empty="No confirmed strengths yet." />
              <DecisionSection title="Concerns" items={fit.concerns} kind="concern" empty="No material concerns identified." />
              <DecisionSection title="Confirm next" items={fit.questions} kind="question" empty="No additional questions generated." />
            </div>

            <div className="grid gap-3 border-t border-border/60 pt-5 sm:grid-cols-2">
              <button
                type="button"
                className="flex min-h-12 items-center justify-between gap-3 rounded-lg border border-border bg-background px-4 py-3 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-expanded={verificationOpen}
                aria-controls={verificationId}
                onClick={() => setVerificationOpen(current => !current)}
              >
                <span className="flex items-center gap-3">
                  <FileCheck2 className="h-4 w-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                  <span>
                    <span className="block text-sm font-semibold text-foreground">Verify property facts</span>
                    <span className="block text-xs text-muted-foreground">Correct zoning, buildability, or capacity</span>
                  </span>
                </span>
                <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${verificationOpen ? "rotate-180" : ""}`} aria-hidden="true" />
              </button>

              <button
                type="button"
                className="flex min-h-12 items-center justify-between gap-3 rounded-lg border border-border bg-background px-4 py-3 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-expanded={checklistOpen}
                aria-controls={checklistId}
                onClick={() => setChecklistOpen(current => !current)}
              >
                <span className="flex items-center gap-3">
                  <ClipboardCheck className="h-4 w-4 text-primary" aria-hidden="true" />
                  <span>
                    <span className="block text-sm font-semibold text-foreground">Open due diligence</span>
                    <span className="block text-xs text-muted-foreground">
                      {verifiedCount} of {dueDiligence.length} items verified
                    </span>
                  </span>
                </span>
                <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${checklistOpen ? "rotate-180" : ""}`} aria-hidden="true" />
              </button>
            </div>

            {verificationOpen && (
              <div id={verificationId} className="animate-in fade-in slide-in-from-top-1 duration-200">
                <EvidenceVerification
                  candidateId={candidate.id}
                  searchId={searchId}
                  siteCapacityMinimum={criteria.siteCapacityMinVehicles}
                  evaluations={result.evaluations}
                  evidence={evidence}
                />
              </div>
            )}

            {checklistOpen && (
              <div id={checklistId} className="animate-in fade-in slide-in-from-top-1 duration-200">
                <DueDiligenceChecklist
                  items={dueDiligence}
                  candidateId={candidate.id}
                  searchId={searchId}
                />
              </div>
            )}
          </div>
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="mt-1 truncate text-[13px] font-medium capitalize text-foreground" title={value}>{value}</div>
    </div>
  );
}

function AcquisitionGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-md border border-border bg-background p-3">
      <h6 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{title}</h6>
      <div className="mt-2 grid gap-2">{children}</div>
    </section>
  );
}

function DecisionReason({ detail, kind }: { detail: string; kind: DecisionKind }) {
  return (
    <div className={`rounded-md border-l-2 bg-background px-3 py-2.5 ${
      kind === "concern"
        ? "border-l-amber-500"
        : kind === "question"
          ? "border-l-sky-500"
          : "border-l-emerald-500"
    }`}>
      <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        {kind === "concern" ? "Constraint" : kind === "question" ? "Next step" : "Support"}
      </div>
      <p className="mt-1 text-[13px] leading-5 text-foreground">{detail}</p>
    </div>
  );
}

function DecisionSection({
  title,
  items,
  kind,
  empty,
}: {
  title: string;
  items: string[];
  kind: DecisionKind;
  empty: string;
}) {
  return (
    <section>
      <h5 className="text-sm font-semibold text-foreground">{title}</h5>
      <div className="mt-3 grid gap-2">
        {items.length > 0 ? items.slice(0, 3).map((detail, index) => (
          <DecisionReason key={`${detail}-${index}`} detail={detail} kind={kind} />
        )) : (
          <p className="rounded-md border border-border bg-background px-3 py-2.5 text-xs text-muted-foreground">{empty}</p>
        )}
      </div>
    </section>
  );
}