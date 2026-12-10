import { useState } from "react";
import { BuyerSearchCriteria, COMMERCIAL_CLASSES } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Card, CardContent } from "@/components/ui/card";
import { Info } from "lucide-react";

interface CriteriaFormProps {
  initialCriteria: BuyerSearchCriteria;
  onSave: (criteria: BuyerSearchCriteria) => void;
  onCancel: () => void;
}

export function CriteriaForm({ initialCriteria, onSave, onCancel }: CriteriaFormProps) {
  const [formData, setFormData] = useState<BuyerSearchCriteria>(initialCriteria);

  // Helper to format currency
  const formatCurrency = (val: number) => {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(val);
  };

  const handleClassToggle = (cls: string) => {
    const current = formData.allowedClasses;
    if (current.includes(cls as any)) {
      if (current.length === 1) return; // Prevent empty classes
      setFormData({ ...formData, allowedClasses: current.filter(c => c !== cls) as any });
    } else {
      setFormData({ ...formData, allowedClasses: [...current, cls] as any });
    }
  };

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden [&_*]:max-w-full">
      <ScrollArea className="min-h-0 min-w-0 flex-1 overflow-x-hidden px-1">
        <div className="w-full min-w-0 space-y-6 pb-4">
        <section className="space-y-4">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground border-b border-border pb-2">Location & Radius</h3>
          
          <div className="space-y-2">
            <Label htmlFor="anchorAddress">Anchor Address</Label>
            <Input 
              id="anchorAddress" 
              value={formData.anchorAddress} 
              onChange={e => setFormData({
                ...formData,
                anchorAddress: e.target.value,
                anchorLatitude: undefined,
                anchorLongitude: undefined,
              })} 
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="maxDrivingMiles">Max Driving Distance (Miles)</Label>
            <Input 
              id="maxDrivingMiles" 
              type="number" 
              min={0.1}
              step={0.1}
              value={formData.maxDrivingMiles} 
              onChange={e => setFormData({ ...formData, maxDrivingMiles: Number(e.target.value) })} 
            />
          </div>
        </section>

        <section className="space-y-4">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground border-b border-border pb-2">Property Types</h3>
          <div className="space-y-2">
            <Label>Project strategy</Label>
            <div className="grid gap-2 sm:grid-cols-2">
              {([
                ["new_construction", "New construction", "Screen current listings for a planned building and site program."],
                ["conversion", "Conversion", "Require an existing building target; redevelopment remains a diligence question."],
              ] as const).map(([value, label, description]) => (
                <button
                  key={value}
                  type="button"
                  className={`rounded-md border p-3 text-left transition-colors ${
                    formData.projectStrategy === value
                      ? "border-primary bg-primary/10"
                      : "border-border bg-muted/20 hover:bg-muted/40"
                  }`}
                  onClick={() => setFormData({ ...formData, projectStrategy: value })}
                  aria-pressed={formData.projectStrategy === value}
                >
                  <div className="text-sm font-semibold">{label}</div>
                  <div className="mt-1 text-xs leading-5 text-muted-foreground">{description}</div>
                </button>
              ))}
            </div>
            <p className="text-xs leading-5 text-muted-foreground">
              Switching the strategy changes evaluation only. Save it, then run screening when you are ready; provider discovery is not triggered by this toggle.
            </p>
          </div>
          <div className="rounded-md border border-primary/25 bg-primary/5 p-3 text-sm">
            <div className="font-semibold">Business-compatible zoning required</div>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              A top choice needs identified evidence that the electrical contractor use, equipment storage, warehouse-style building, and employee or fleet parking are permitted. Listing class and marketing text are not proof.
            </p>
          </div>
          <div className="space-y-3 rounded-md border border-border bg-muted/20 p-3">
             <div className="flex min-w-0 items-center justify-between gap-4">
               <div className="min-w-0 break-words">
                <Label htmlFor="industrialFirst">Industrial-first ranking</Label>
                <div className="text-xs text-muted-foreground">Prioritize industrial, warehouse, compatible commercial, and viable land opportunities.</div>
              </div>
              <Switch
                id="industrialFirst"
                checked={formData.usePreference === "industrial-first"}
                onCheckedChange={checked => setFormData({
                  ...formData,
                  usePreference: checked ? "industrial-first" : "broad",
                })}
              />
            </div>
             <div className="flex min-w-0 items-center justify-between gap-4 border-t border-border/60 pt-3">
               <div className="min-w-0 break-words">
                <Label htmlFor="residentialFallbacks">Residential redevelopment fallbacks</Label>
                <div className="text-xs text-muted-foreground">
                  {formData.usePreference === "industrial-first"
                    ? "Keep multifamily listings as lower-priority options."
                    : "Used when industrial-first ranking is turned on."}
                </div>
              </div>
              <Switch
                id="residentialFallbacks"
                checked={formData.includeResidentialFallbacks}
                disabled={formData.usePreference !== "industrial-first"}
                onCheckedChange={checked => setFormData({ ...formData, includeResidentialFallbacks: checked })}
              />
            </div>
          </div>
          
           <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
            {COMMERCIAL_CLASSES.map(cls => (
              <div key={cls} className="flex items-center space-x-2 bg-muted/20 p-2 rounded-md border border-border/50">
                <Checkbox 
                  id={`cls-${cls}`} 
                  checked={formData.allowedClasses.includes(cls as any)}
                  onCheckedChange={() => handleClassToggle(cls)}
                />
                <Label htmlFor={`cls-${cls}`} className="capitalize cursor-pointer flex-1">{cls}</Label>
              </div>
            ))}
          </div>

          <div className="rounded-md border border-border/50 bg-muted/20 p-3">
            <Label>Business inventory</Label>
            <div className="mt-1 text-xs text-muted-foreground">
              Multi-suite and multi-unit commercial properties are eligible. Residential-only marketing and subtypes are excluded; intended use and zoning are still screened.
            </div>
          </div>
        </section>

        <section className="space-y-4">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground border-b border-border pb-2">Site Requirements</h3>
          
            <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
             {formData.projectStrategy === "conversion" ? (
               <div className="space-y-2">
                 <Label htmlFor="minSqft">Min Existing Building Sqft</Label>
                 <Input
                   id="minSqft"
                   type="number"
                   min={0}
                   value={formData.existingBuildingMinSqft}
                   onChange={e => setFormData({ ...formData, existingBuildingMinSqft: Number(e.target.value) })}
                 />
               </div>
             ) : (
               <div className="rounded-md border border-border bg-muted/20 p-3 text-xs leading-5 text-muted-foreground">
                 <div className="font-semibold text-foreground">Existing building size</div>
                 <div className="mt-1">Not a new-construction requirement. The site-program screen uses the planned building, parking/circulation, and reserve instead.</div>
               </div>
             )}
            <div className="space-y-2">
              <Label htmlFor="minVehicles">Min Vehicles Capacity</Label>
              <Input 
                id="minVehicles" 
                type="number" 
                min={0}
                value={formData.siteCapacityMinVehicles} 
                onChange={e => setFormData({ ...formData, siteCapacityMinVehicles: Number(e.target.value) })} 
              />
            </div>
          </div>
          <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="plannedBuildingSqft">Planned single-story building</Label>
              <Input id="plannedBuildingSqft" type="number" min={1} value={formData.plannedBuildingSqft}
                onChange={e => setFormData({ ...formData, plannedBuildingSqft: Number(e.target.value) })} />
              <p className="text-xs text-muted-foreground">Equipment and material storage footprint, in sqft.</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="parkingProgramSqft">Parking plus circulation area</Label>
              <Input id="parkingProgramSqft" type="number" min={1} value={formData.parkingProgramSqft}
                onChange={e => setFormData({ ...formData, parkingProgramSqft: Number(e.target.value) })} />
              <p className="text-xs text-muted-foreground">About 7,000 sqft for 20 vehicles.</p>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="siteReserve">Site-constraint reserve (%)</Label>
            <Input id="siteReserve" type="number" min={0} max={80} value={formData.siteConstraintReservePercent}
              onChange={e => setFormData({ ...formData, siteConstraintReservePercent: Number(e.target.value) })} />
            <p className="text-xs leading-5 text-muted-foreground">Conservative allowance for access, setbacks, landscaping, drainage, and parcel shape. Screening only.</p>
          </div>

          <div className="space-y-3 pt-2">
            <div className="flex items-center justify-between">
              <Label className="text-sm font-medium">Vacant Land Requirements</Label>
            </div>
            <div className="flex items-center space-x-2 ml-1">
              <Checkbox 
                id="zoning" 
                checked={true}
                disabled
              />
              <Label htmlFor="zoning" className="text-sm cursor-pointer opacity-70">Must have verified zoning (Required)</Label>
            </div>
            <div className="flex items-center space-x-2 ml-1">
              <Checkbox 
                id="buildability" 
                checked={true}
                disabled
              />
              <Label htmlFor="buildability" className="text-sm cursor-pointer opacity-70">Must have verified buildability (Required)</Label>
            </div>
          </div>
        </section>

        <section className="space-y-4">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground border-b border-border pb-2">Financial Scenarios</h3>
          
             <Card className="min-w-0 bg-primary/5 border-primary/20">
            <CardContent className="min-w-0 space-y-4 p-4">
              <div className="flex items-start gap-3 text-sm text-primary/80">
                <Info className="w-5 h-5 shrink-0 mt-0.5" />
                <p>
                   <strong>{formData.projectStrategy === "new_construction" ? "New construction" : "Conversion"}</strong> is screened against the purchase budget. Complete project affordability remains subject to verified cost evidence.
                </p>
              </div>
              
              <div className="space-y-4 pt-2">
                <div className="space-y-2">
                  <Label htmlFor="maxBudget" className="text-primary font-semibold">Max All-In Budget</Label>
                  <Input 
                    id="maxBudget" 
                    type="number" 
                    min={1}
                    className="border-primary/30 focus-visible:ring-primary/50"
                    value={formData.maxAllInBudget} 
                    onChange={e => setFormData({ ...formData, maxAllInBudget: Number(e.target.value) })} 
                  />
                  <div className="text-xs text-muted-foreground text-right">{formatCurrency(formData.maxAllInBudget)}</div>
                </div>
                
                 <div className="space-y-2">
                   <Label htmlFor="allowance">{formData.projectStrategy === "new_construction" ? "Total new-construction allowance" : "Construction allowance (for land)"}</Label>
                  <Input 
                    id="allowance" 
                    type="number" 
                    min={0}
                     value={formData.projectStrategy === "new_construction"
                       ? (formData.newConstructionAllowance ?? formData.constructionAllowance)
                       : formData.constructionAllowance}
                     onChange={e => setFormData({
                       ...formData,
                       ...(formData.projectStrategy === "new_construction"
                         ? { newConstructionAllowance: Number(e.target.value) }
                         : { constructionAllowance: Number(e.target.value) }),
                     })}
                  />
                   <div className="text-xs text-muted-foreground text-right">
                     {formatCurrency(formData.projectStrategy === "new_construction"
                       ? (formData.newConstructionAllowance ?? formData.constructionAllowance)
                       : formData.constructionAllowance)}
                   </div>
                </div>

                 {formData.projectStrategy === "new_construction" && (
                   <div className="grid gap-3 sm:grid-cols-2">
                     {([
                       ["siteworkAllowance", "Sitework allowance"],
                       ["demolitionAllowance", "Demolition allowance"],
                       ["softCostAllowance", "Soft-cost allowance"],
                       ["contingencyAllowance", "Contingency allowance"],
                     ] as const).map(([field, label]) => (
                       <div className="space-y-1" key={field}>
                         <Label htmlFor={field} className="text-xs">{label} (optional)</Label>
                         <Input
                           id={field}
                           type="number"
                           min={0}
                           placeholder="Unbudgeted"
                           value={formData[field] ?? ""}
                           onChange={e => setFormData({
                             ...formData,
                             [field]: e.target.value === "" ? undefined : Number(e.target.value),
                           })}
                         />
                       </div>
                     ))}
                   </div>
                 )}

                <div className="p-3 bg-background rounded border border-border text-xs space-y-2">
                  <div className="flex justify-between">
                     <span>{formData.projectStrategy === "new_construction" ? "Max purchase budget:" : "Max purchase (existing):"}</span>
                    <span className="font-mono font-medium">{formatCurrency(formData.maxAllInBudget)}</span>
                  </div>
                  <div className="flex justify-between text-muted-foreground">
                     <span>Screening purchase headroom:</span>
                     <span className="font-mono">{formatCurrency(Math.max(0, formData.maxAllInBudget -
                       (formData.projectStrategy === "new_construction"
                         ? (formData.newConstructionAllowance ?? formData.constructionAllowance)
                         : formData.constructionAllowance)))}</span>
                  </div>
                   {formData.projectStrategy === "new_construction" && (
                     <div className="border-t border-border pt-2 text-muted-foreground">
                       Missing or unverified sitework, demolition, soft costs, and contingency keep complete affordability unknown. The allowance is not a claim of realistic construction cost.
                     </div>
                   )}
                </div>
              </div>
            </CardContent>
          </Card>
        </section>

        <section className="space-y-4 pt-2">
           <div className="flex items-center justify-between bg-muted/20 p-3 rounded-md border border-border/50">
            <div className="space-y-0.5">
              <Label htmlFor="alerts">Active Alerts</Label>
              <div className="text-xs text-muted-foreground">Receive notifications for new matches</div>
            </div>
            <Switch 
              id="alerts" 
              checked={formData.activeAlerts}
              onCheckedChange={checked => setFormData({ ...formData, activeAlerts: checked })}
            />
          </div>
        </section>

        </div>
      </ScrollArea>
      <div className="flex min-w-0 shrink-0 flex-col-reverse gap-2 border-t border-border bg-background px-1 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:flex-row sm:justify-end">
        <Button variant="outline" className="w-full sm:w-auto" onClick={onCancel}>Cancel</Button>
        <Button className="w-full sm:w-auto" onClick={() => onSave(formData)}>Save Criteria</Button>
      </div>
    </div>
  );
}