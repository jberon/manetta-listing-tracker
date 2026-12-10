import { useEffect, useState } from "react";
import { Check, ChevronDown, Loader2 } from "lucide-react";

import {
  type BuyerRequirementEvaluation,
  useUpdateChecklist,
  useUpdateEvidence,
} from "@/hooks/use-buyer-searches";
import type { BuyerDueDiligence, BuyerEvidence } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import {
  type ChecklistDraft,
  type ChecklistStatus,
  updateChecklistDraft,
} from "@/lib/checklist-draft";

type EvidenceField = "zoning" | "buildability" | "siteCapacityVehicles" | "residentialDevelopment";

const VERIFICATION_ITEMS: Array<{
  field: EvidenceField;
  requirement: string;
  title: string;
  description: string;
}> = [
  {
    field: "zoning",
    requirement: "verifiedZoning",
    title: "Zoning and allowed use",
    description: "Confirm that the intended use is permitted.",
  },
  {
    field: "buildability",
    requirement: "verifiedBuildability",
    title: "Buildability",
    description: "Confirm that planned improvements are practical and approvable.",
  },
  {
    field: "siteCapacityVehicles",
    requirement: "siteCapacity",
    title: "Vehicle capacity",
    description: "Confirm the achievable number of vehicle spaces.",
  },
  {
    field: "residentialDevelopment",
    requirement: "businessZoningCompatibility",
    title: "Residential-development evidence",
    description: "Record an apartment approval, proposal, marketing claim, or other research lead separately from zoning permission.",
  },
];

const CHECKLIST_LABELS: Record<string, string> = {
  ownershipTitle: "Ownership and title",
  zoning: "Zoning and permitted use",
  buildabilitySitePlan: "Buildability and site plan",
  parkingCapacity: "Parking and vehicle capacity",
  utilities: "Utilities",
  environmental: "Environmental review",
  accessEgress: "Access and egress",
  financing: "Financing",
};

const STATUS_LABELS: Record<ChecklistStatus, string> = {
  open: "Open",
  in_progress: "In progress",
  verified: "Verified",
  blocked: "Blocked",
  not_applicable: "Not applicable",
};

function titleCase(value: string) {
  return value
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_/]/g, " ")
    .replace(/\b\w/g, character => character.toUpperCase());
}

function checklistLabel(value: string) {
  return CHECKLIST_LABELS[value] || titleCase(value);
}

function evidenceSummary(evidence?: BuyerEvidence) {
  if (!evidence || evidence.status === "unknown") return "Not confirmed";
  if (typeof evidence.value === "number") {
    return `${evidence.value} vehicles confirmed`;
  }
  if (evidence.value && typeof evidence.value === "object" && "claim" in evidence.value) {
    const claim = String((evidence.value as { claim?: unknown }).claim || "claim");
    return `${claim.charAt(0).toUpperCase()}${claim.slice(1)} residential signal`;
  }
  return evidence.status === "pass" ? "Confirmed workable" : "Confirmed concern";
}

export function selectResidentialDevelopmentEvidence(evidence: BuyerEvidence[]): BuyerEvidence | undefined {
  const residential = evidence.filter(entry => {
    if (entry.field !== "residentialDevelopment" || !entry.value || typeof entry.value !== "object") return false;
    const value = entry.value as { kind?: unknown; claim?: unknown; authority?: unknown };
    return value.kind === "residential_development" &&
      ["approved", "proposed", "marketed", "existing", "unknown"].includes(String(value.claim)) &&
      ["official_approval", "official_record", "listing", "broker", "user_observation", "other"].includes(String(value.authority));
  });
  return residential.find(entry => {
    const value = entry.value as { authority?: unknown; authoritative?: unknown };
    return value.authoritative === true && (value.authority === "official_approval" || value.authority === "official_record");
  }) || residential[0];
}

export function EvidenceVerification({
  candidateId,
  searchId,
  siteCapacityMinimum,
  evaluations,
  evidence,
}: {
  candidateId: string;
  searchId: string;
  siteCapacityMinimum: number;
  evaluations: BuyerRequirementEvaluation[];
  evidence: BuyerEvidence[];
}) {
  return (
    <section aria-labelledby={`verification-heading-${candidateId}`} className="rounded-lg border border-border bg-background p-4 sm:p-5">
      <div className="mb-4">
        <h5 id={`verification-heading-${candidateId}`} className="text-sm font-semibold text-foreground">
          Verify or correct a fact
        </h5>
        <p className="mt-1 text-xs leading-5 text-muted-foreground">
          Saved evidence updates the screening result. Open only the fact you need to change.
        </p>
      </div>
      <div className="divide-y divide-border">
        {VERIFICATION_ITEMS.map(item => (
          <EvidenceEditor
            key={item.field}
            candidateId={candidateId}
            searchId={searchId}
            siteCapacityMinimum={siteCapacityMinimum}
            field={item.field}
            title={item.title}
            description={item.description}
            evaluation={evaluations.find(evaluation => evaluation.requirement === item.requirement)}
            currentEvidence={item.field === "residentialDevelopment"
              ? selectResidentialDevelopmentEvidence(evidence)
              : evidence.find(entry => entry.field === item.field)}
          />
        ))}
      </div>
    </section>
  );
}

function EvidenceEditor({
  candidateId,
  searchId,
  siteCapacityMinimum,
  field,
  title,
  description,
  evaluation,
  currentEvidence,
}: {
  candidateId: string;
  searchId: string;
  siteCapacityMinimum: number;
  field: EvidenceField;
  title: string;
  description: string;
  evaluation?: BuyerRequirementEvaluation;
  currentEvidence?: BuyerEvidence;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const editorId = `evidence-editor-${candidateId}-${field}`;

  return (
    <div className="py-3 first:pt-0 last:pb-0">
      <button
        type="button"
        className="flex w-full items-center justify-between gap-4 rounded-md px-1 py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-expanded={isEditing}
        aria-controls={editorId}
        onClick={() => setIsEditing(current => !current)}
      >
        <span>
          <span className="block text-[13px] font-medium text-foreground">{title}</span>
          <span className="mt-0.5 block text-xs text-muted-foreground">{description}</span>
        </span>
        <span className="flex shrink-0 items-center gap-2 text-xs font-medium text-muted-foreground">
          <span className="hidden sm:inline">{evidenceSummary(currentEvidence)}</span>
          <span>{isEditing ? "Close" : "Verify"}</span>
          <ChevronDown className={`h-3.5 w-3.5 transition-transform ${isEditing ? "rotate-180" : ""}`} aria-hidden="true" />
        </span>
      </button>
      {isEditing && (
        <div id={editorId} className="pt-3">
          <EvidenceForm
            candidateId={candidateId}
            searchId={searchId}
            siteCapacityMinimum={siteCapacityMinimum}
            field={field}
            evaluation={evaluation}
            currentEvidence={currentEvidence}
            onSaved={() => setIsEditing(false)}
          />
        </div>
      )}
    </div>
  );
}

function EvidenceForm({
  candidateId,
  searchId,
  siteCapacityMinimum,
  field,
  evaluation,
  currentEvidence,
  onSaved,
}: {
  candidateId: string;
  searchId: string;
  siteCapacityMinimum: number;
  field: EvidenceField;
  evaluation?: BuyerRequirementEvaluation;
  currentEvidence?: BuyerEvidence;
  onSaved: () => void;
}) {
  const suggestedCapacity = typeof currentEvidence?.value === "number"
    ? currentEvidence.value
    : typeof evaluation?.evidence === "number"
      ? evaluation.evidence
      : evaluation?.evidence && typeof evaluation.evidence === "object"
        ? (() => {
            const value = evaluation.evidence as {
              existingVehicles?: unknown;
              potentialVehicles?: unknown;
            };
            return typeof value.potentialVehicles === "number"
              ? value.potentialVehicles
              : typeof value.existingVehicles === "number"
                ? value.existingVehicles
                : undefined;
          })()
        : undefined;
  const initialStatus = (
    currentEvidence?.status || evaluation?.status || "unknown"
  ) as "pass" | "fail" | "unknown";
  const currentResidential = field === "residentialDevelopment" && currentEvidence?.value && typeof currentEvidence.value === "object"
    ? currentEvidence.value as {
        claim?: string;
        authority?: string;
        sourceUrl?: string;
      }
    : undefined;
  const currentCompatibility = field === "zoning" && currentEvidence?.value && typeof currentEvidence.value === "object" &&
    "compatibility" in currentEvidence.value
    ? String((currentEvidence.value as { compatibility: unknown }).compatibility)
    : initialStatus === "pass" ? "permitted" : initialStatus === "fail" ? "incompatible" : "unknown";
  const [zoningCompatibility, setZoningCompatibility] = useState(currentCompatibility);
  const currentSourceType = field === "zoning" && currentEvidence?.value && typeof currentEvidence.value === "object" &&
    "sourceType" in currentEvidence.value
    ? String((currentEvidence.value as { sourceType: unknown }).sourceType)
    : "other";
  const [zoningSourceType, setZoningSourceType] = useState(currentSourceType);
  const [residentialClaim, setResidentialClaim] = useState(currentResidential?.claim || "unknown");
  const [residentialAuthority, setResidentialAuthority] = useState(currentResidential?.authority || "other");
  const [residentialSourceUrl, setResidentialSourceUrl] = useState(currentResidential?.sourceUrl || "");
  const [status, setStatus] = useState(initialStatus);
  const [capacity, setCapacity] = useState(suggestedCapacity == null ? "" : String(suggestedCapacity));
  const [source, setSource] = useState(currentEvidence?.source || "");
  const [note, setNote] = useState(currentEvidence?.note || "");
  const updateEvidence = useUpdateEvidence();
  const { toast } = useToast();

  useEffect(() => {
    const nextStatus = (currentEvidence?.status || evaluation?.status || "unknown") as typeof status;
    setStatus(nextStatus);
    setSource(currentEvidence?.source || "");
    setNote(currentEvidence?.note || "");
    setCapacity(suggestedCapacity == null ? "" : String(suggestedCapacity));
    setZoningCompatibility(currentCompatibility);
    setZoningSourceType(currentSourceType);
    setResidentialClaim(currentResidential?.claim || "unknown");
    setResidentialAuthority(currentResidential?.authority || "other");
    setResidentialSourceUrl(currentResidential?.sourceUrl || "");
  }, [currentEvidence?.id]);

  const numericCapacity = Number(capacity);
  const capacityIsValid = field !== "siteCapacityVehicles" ||
    status === "unknown" ||
    (capacity.trim() !== "" && Number.isFinite(numericCapacity) && numericCapacity >= 0);
  const effectiveStatus = field === "siteCapacityVehicles" && status !== "unknown" && capacityIsValid
    ? numericCapacity >= siteCapacityMinimum ? "pass" : "fail"
    : status;

  const save = () => {
    const zoningStatus = zoningCompatibility === "permitted" ? "pass" : zoningCompatibility === "incompatible" ? "fail" : "unknown";
    const value = field === "siteCapacityVehicles"
      ? effectiveStatus === "unknown" ? undefined : numericCapacity
      : field === "residentialDevelopment"
        ? {
            kind: "residential_development",
            claim: residentialClaim,
            authority: residentialAuthority,
            authoritative: residentialAuthority === "official_approval" || residentialAuthority === "official_record",
            ...(residentialSourceUrl.trim() ? { sourceUrl: residentialSourceUrl.trim() } : {}),
          }
      : field === "zoning" ? undefined : effectiveStatus === "unknown" ? undefined : effectiveStatus === "pass";
    updateEvidence.mutate({
      candidateId,
      searchId,
      data: {
        field,
        status: field === "zoning" ? zoningStatus : field === "residentialDevelopment" ? "unknown" : effectiveStatus,
        value,
        zoningCompatibility: field === "zoning" ? zoningCompatibility as "permitted" | "conditional" | "unknown" | "incompatible" : undefined,
        zoningSourceType: field === "zoning" ? zoningSourceType as "municipal" | "parcel" | "attorney" | "listing" | "broker" | "other" : undefined,
        source: source.trim() || undefined,
        note: note.trim() || undefined,
      },
    }, {
      onSuccess: () => {
        toast({
          title: "Property fact saved",
          description: "The screening result has been refreshed with your evidence.",
        });
        onSaved();
      },
      onError: error => toast({
        title: "Could not save this fact",
        description: error.message,
        variant: "destructive",
      }),
    });
  };

  return (
    <div className="space-y-3 rounded-md border border-border bg-muted/15 p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1.5 block text-xs font-medium text-foreground" htmlFor={`status-${candidateId}-${field}`}>
            Verification
          </label>
          <Select
            value={field === "zoning"
              ? zoningCompatibility
              : field === "siteCapacityVehicles" && status !== "unknown"
                ? "confirmed"
                : field === "residentialDevelopment" ? "unknown" : status}
            disabled={updateEvidence.isPending}
            onValueChange={value => {
              if (field === "zoning") {
                setZoningCompatibility(value);
                setStatus(value === "permitted" ? "pass" : value === "incompatible" ? "fail" : "unknown");
                return;
              }
              if (field === "siteCapacityVehicles") {
                setStatus(value === "unknown"
                  ? "unknown"
                  : Number(capacity) >= siteCapacityMinimum ? "pass" : "fail");
                return;
              }
              if (field === "residentialDevelopment") return;
              setStatus(value as typeof status);
            }}
          >
            <SelectTrigger id={`status-${candidateId}-${field}`} className="h-9 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {field === "zoning" ? (
                <>
                  <SelectItem value="permitted">Permitted by right</SelectItem>
                  <SelectItem value="conditional">Conditional / special approval</SelectItem>
                  <SelectItem value="incompatible">Incompatible / prohibited</SelectItem>
                  <SelectItem value="unknown">Not confirmed</SelectItem>
                </>
              ) : field === "siteCapacityVehicles" ? (
                <SelectItem value="confirmed">Confirmed count</SelectItem>
              ) : field === "residentialDevelopment" ? (
                <SelectItem value="unknown">Recorded research signal</SelectItem>
              ) : (
                <>
                  <SelectItem value="pass">Confirmed workable</SelectItem>
                  <SelectItem value="fail">Confirmed concern</SelectItem>
                </>
              )}
              {field !== "zoning" && field !== "residentialDevelopment" && <SelectItem value="unknown">Not confirmed</SelectItem>}
            </SelectContent>
          </Select>
        </div>
        {field === "siteCapacityVehicles" ? (
          <div>
            <label className="mb-1.5 block text-xs font-medium text-foreground" htmlFor={`capacity-${candidateId}`}>
              Achievable vehicle spaces
            </label>
            <Input
              id={`capacity-${candidateId}`}
              type="number"
              min={0}
              value={capacity}
              disabled={updateEvidence.isPending || status === "unknown"}
              onChange={event => setCapacity(event.target.value)}
              className="h-9 text-xs"
              aria-invalid={!capacityIsValid}
            />
          </div>
        ) : (
          <div>
            <label className="mb-1.5 block text-xs font-medium text-foreground" htmlFor={`source-${candidateId}-${field}`}>
              Source
            </label>
            <Input
              id={`source-${candidateId}-${field}`}
              value={source}
              maxLength={200}
              disabled={updateEvidence.isPending}
              onChange={event => setSource(event.target.value)}
              placeholder="Document, person, or URL"
              className="h-9 text-xs"
            />
          </div>
        )}
      </div>
      {field === "zoning" && (
        <div>
          <label className="mb-1.5 block text-xs font-medium text-foreground" htmlFor={`source-type-${candidateId}`}>
            Evidence authority
          </label>
          <Select value={zoningSourceType} onValueChange={setZoningSourceType} disabled={updateEvidence.isPending}>
            <SelectTrigger id={`source-type-${candidateId}`} className="h-9 text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="municipal">Municipal zoning/code source</SelectItem>
              <SelectItem value="parcel">Official parcel/zoning record</SelectItem>
              <SelectItem value="attorney">Attorney zoning opinion</SelectItem>
              <SelectItem value="listing">Listing or marketing material</SelectItem>
              <SelectItem value="broker">Broker or agent statement</SelectItem>
              <SelectItem value="other">Other source</SelectItem>
            </SelectContent>
          </Select>
          <p className="mt-1 text-[11px] leading-4 text-muted-foreground">Listing and broker statements remain unconfirmed and cannot support an A or B grade.</p>
        </div>
      )}
      {field === "residentialDevelopment" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-foreground" htmlFor={`residential-claim-${candidateId}`}>
              Research signal
            </label>
            <Select value={residentialClaim} onValueChange={setResidentialClaim} disabled={updateEvidence.isPending}>
              <SelectTrigger id={`residential-claim-${candidateId}`} className="h-9 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="approved">Approved residential development</SelectItem>
                <SelectItem value="proposed">Proposed residential development</SelectItem>
                <SelectItem value="marketed">Residential marketing claim</SelectItem>
                <SelectItem value="existing">Existing residential use</SelectItem>
                <SelectItem value="unknown">Unresolved claim</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-foreground" htmlFor={`residential-authority-${candidateId}`}>
              Source authority
            </label>
            <Select value={residentialAuthority} onValueChange={setResidentialAuthority} disabled={updateEvidence.isPending}>
              <SelectTrigger id={`residential-authority-${candidateId}`} className="h-9 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="official_approval">Official approval record</SelectItem>
                <SelectItem value="official_record">Official public record</SelectItem>
                <SelectItem value="listing">Listing or marketing material</SelectItem>
                <SelectItem value="broker">Broker or agent statement</SelectItem>
                <SelectItem value="user_observation">User observation</SelectItem>
                <SelectItem value="other">Other source</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-medium text-foreground" htmlFor={`residential-url-${candidateId}`}>
              Supporting source URL (optional)
            </label>
            <Input
              id={`residential-url-${candidateId}`}
              value={residentialSourceUrl}
              maxLength={500}
              disabled={updateEvidence.isPending}
              onChange={event => setResidentialSourceUrl(event.target.value)}
              placeholder="Official record or original listing URL"
              className="h-9 text-xs"
            />
            <p className="mt-1 text-[11px] leading-4 text-muted-foreground">This signal is shown as a development conflict. It does not prove contractor permission or a legal prohibition.</p>
          </div>
        </div>
      )}
      {field === "siteCapacityVehicles" && (
        <div>
          <label className="mb-1.5 block text-xs font-medium text-foreground" htmlFor={`source-${candidateId}-${field}`}>
            Source
          </label>
          <Input
            id={`source-${candidateId}-${field}`}
            value={source}
            maxLength={200}
            disabled={updateEvidence.isPending}
            onChange={event => setSource(event.target.value)}
            placeholder="Site plan, broker, engineer, or URL"
            className="h-9 text-xs"
          />
        </div>
      )}
      <div>
        <label className="mb-1.5 block text-xs font-medium text-foreground" htmlFor={`note-${candidateId}-${field}`}>
          Notes
        </label>
        <Textarea
          id={`note-${candidateId}-${field}`}
          value={note}
          maxLength={1000}
          disabled={updateEvidence.isPending}
          onChange={event => setNote(event.target.value)}
          placeholder="What did you confirm?"
          className="min-h-20 resize-y text-xs"
        />
      </div>
      {!capacityIsValid && (
        <p role="alert" className="text-xs text-destructive">
          Enter a vehicle count of zero or more.
        </p>
      )}
      {field === "siteCapacityVehicles" && status !== "unknown" && capacityIsValid && (
        <p className="text-xs text-muted-foreground">
          {numericCapacity >= siteCapacityMinimum
            ? `This meets the ${siteCapacityMinimum}-vehicle requirement.`
            : `This is below the ${siteCapacityMinimum}-vehicle requirement.`}
        </p>
      )}
      <div className="flex items-center justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onSaved} disabled={updateEvidence.isPending}>
          Cancel
        </Button>
        <Button type="button" size="sm" onClick={save} disabled={updateEvidence.isPending || !capacityIsValid}>
          {updateEvidence.isPending ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              Saving
            </>
          ) : (
            <>
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              Save fact
            </>
          )}
        </Button>
      </div>
    </div>
  );
}

export function DueDiligenceChecklist({
  items,
  candidateId,
  searchId,
}: {
  items: BuyerDueDiligence[];
  candidateId: string;
  searchId: string;
}) {
  const verifiedCount = items.filter(item => item.status === "verified").length;

  return (
    <section aria-labelledby={`checklist-heading-${candidateId}`} className="rounded-lg border border-border bg-background">
      <div className="flex flex-col gap-1 border-b border-border px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div>
          <h5 id={`checklist-heading-${candidateId}`} className="text-sm font-semibold text-foreground">
            Due diligence checklist
          </h5>
          <p className="mt-1 text-xs text-muted-foreground">Track status and the next useful note for each review.</p>
        </div>
        <span className="text-xs font-medium text-muted-foreground">{verifiedCount} of {items.length} verified</span>
      </div>
      {items.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-muted-foreground">No due diligence items are available yet.</p>
      ) : (
        <div className="divide-y divide-border">
          {items.map(item => (
            <ChecklistRow
              key={item.id}
              item={item}
              candidateId={candidateId}
              searchId={searchId}
            />
          ))}
        </div>
      )}
    </section>
  );
}

function ChecklistRow({
  item,
  candidateId,
  searchId,
}: {
  item: BuyerDueDiligence;
  candidateId: string;
  searchId: string;
}) {
  const updateChecklist = useUpdateChecklist();
  const [draft, setDraft] = useState<ChecklistDraft>();
  const { toast } = useToast();
  const server = {
    status: (item.status as ChecklistStatus) || "open",
    note: item.note || "",
    version: item.version,
  };
  const current = updateChecklistDraft(draft, server, {}, {});
  const hasChanges = Boolean(draft?.dirtyNote || draft?.dirtyStatus);

  const save = (status: ChecklistStatus, note: string) => {
    if (status === server.status && note.trim() === server.note) {
      setDraft(undefined);
      return;
    }
    updateChecklist.mutate({
      candidateId,
      searchId,
      data: {
        item: item.item,
        status,
        note: note.trim(),
        expectedVersion: current.baseVersion,
      },
    }, {
      onSuccess: () => {
        setDraft(undefined);
        toast({ title: "Due diligence updated" });
      },
      onError: error => {
        setDraft(undefined);
        toast({
          title: "Could not update due diligence",
          description: error.message,
          variant: "destructive",
        });
      },
    });
  };

  return (
    <div className="grid gap-3 px-4 py-3 sm:grid-cols-[minmax(150px,0.7fr)_minmax(220px,1fr)_140px] sm:items-center sm:px-5">
      <label htmlFor={`checklist-note-${item.id}`} className="text-[13px] font-medium text-foreground">
        {checklistLabel(item.item)}
      </label>
      <Input
        id={`checklist-note-${item.id}`}
        value={current.note}
        maxLength={1000}
        disabled={updateChecklist.isPending}
        onChange={event => setDraft(previous => updateChecklistDraft(
          previous,
          server,
          { note: event.target.value },
          { dirtyNote: true },
        ))}
        onKeyDown={event => {
          if (event.key === "Enter" && hasChanges) {
            event.preventDefault();
            save(current.status, current.note);
          }
        }}
        placeholder="Add source or next step"
        className="h-9 text-xs"
      />
      <div className="flex min-w-0 items-center gap-2">
        <Select
          value={current.status}
          disabled={updateChecklist.isPending}
          onValueChange={value => {
            const nextStatus = value as ChecklistStatus;
            setDraft(previous => updateChecklistDraft(
              previous,
              server,
              { status: nextStatus },
              { dirtyStatus: true },
            ));
          }}
        >
          <SelectTrigger
            aria-label={`Due diligence status for ${checklistLabel(item.item)}`}
            className="h-9 min-w-0 flex-1 text-xs"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent align="end">
            {Object.entries(STATUS_LABELS).map(([value, label]) => (
              <SelectItem key={value} value={value}>{label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        {hasChanges && (
          <Button
            type="button"
            size="icon"
            className="h-9 w-9 shrink-0"
            disabled={updateChecklist.isPending}
            onClick={() => save(current.status, current.note)}
            aria-label={updateChecklist.isPending ? "Saving due diligence item" : "Save due diligence item"}
          >
            {updateChecklist.isPending
              ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              : <Check className="h-3.5 w-3.5" aria-hidden="true" />}
          </Button>
        )}
      </div>
    </div>
  );
}