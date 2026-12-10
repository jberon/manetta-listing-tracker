import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { X, Trash2, AlertCircle, Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";

const REMOVAL_REASONS = [
  { value: "already_renovated", label: "Already Renovated", description: "Property has been recently updated" },
  { value: "not_teardown", label: "Not a Teardown", description: "Structure is too valuable to demolish" },
  { value: "wrong_location", label: "Wrong Location", description: "Not in a desirable area" },
  { value: "too_expensive", label: "Too Expensive", description: "Price doesn't justify investment" },
  { value: "already_sold", label: "Already Sold", description: "Property is no longer available" },
  { value: "not_investment", label: "Not Investment Quality", description: "Doesn't meet investment criteria" },
  { value: "other", label: "Other", description: "Different reason" },
] as const;

interface RemovalDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  listingId: string;
  address: string;
  onSuccess?: () => void;
}

export function RemovalDialog({ open, onOpenChange, listingId, address, onSuccess }: RemovalDialogProps) {
  const [selectedReason, setSelectedReason] = useState<string>("");
  const [reasonDetails, setReasonDetails] = useState("");
  const { toast } = useToast();

  const removeMutation = useMutation({
    mutationFn: async () => {
      return apiRequest("POST", `/api/listings/${listingId}/remove`, {
        reason: selectedReason,
        reasonDetails: reasonDetails.trim() || null,
      });
    },
    onSuccess: () => {
      toast({
        title: "Property removed",
        description: "Your feedback helps improve our recommendations.",
      });
      queryClient.invalidateQueries({ queryKey: ["/api/listings"] });
      queryClient.invalidateQueries({ queryKey: ["/api/removal-feedback"] });
      setSelectedReason("");
      setReasonDetails("");
      onOpenChange(false);
      onSuccess?.();
    },
    onError: () => {
      toast({
        title: "Error",
        description: "Failed to remove property. Please try again.",
        variant: "destructive",
      });
    },
  });

  const handleSubmit = () => {
    if (!selectedReason) {
      toast({
        title: "Select a reason",
        description: "Please select why this property should be removed.",
        variant: "destructive",
      });
      return;
    }
    removeMutation.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md max-w-[95vw] max-h-[90vh] flex flex-col p-0">
        <DialogHeader className="p-4 pb-2 shrink-0">
          <DialogTitle className="flex items-center gap-2">
            <Trash2 className="h-5 w-5 text-destructive" />
            Remove Property
          </DialogTitle>
          <DialogDescription className="text-left text-sm">
            Removing <span className="font-medium">{address}</span>
          </DialogDescription>
        </DialogHeader>

        <ScrollArea className="flex-1 px-4">
          <div className="space-y-4 pb-4">
            <div className="space-y-2">
              <Label className="text-sm font-medium">Why should this property be removed?</Label>
              <RadioGroup value={selectedReason} onValueChange={setSelectedReason} className="space-y-1.5">
                {REMOVAL_REASONS.map((reason) => (
                  <div
                    key={reason.value}
                    className="flex items-center space-x-3 rounded-md border p-2.5 hover-elevate cursor-pointer"
                    onClick={() => setSelectedReason(reason.value)}
                    data-testid={`radio-reason-${reason.value}`}
                  >
                    <RadioGroupItem value={reason.value} id={reason.value} />
                    <Label htmlFor={reason.value} className="text-sm font-medium cursor-pointer flex-1">
                      {reason.label}
                    </Label>
                  </div>
                ))}
              </RadioGroup>
            </div>

            <div className="space-y-2">
              <Label htmlFor="comments" className="text-sm font-medium">
                Comments (optional)
              </Label>
              <Textarea
                id="comments"
                placeholder="Tell us more about why this property doesn't fit..."
                value={reasonDetails}
                onChange={(e) => setReasonDetails(e.target.value)}
                className="resize-none"
                rows={3}
                data-testid="input-reason-details"
              />
            </div>
          </div>
        </ScrollArea>

        <DialogFooter className="p-4 pt-2 shrink-0 flex-col gap-2 sm:flex-row border-t">
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={removeMutation.isPending}
            className="w-full sm:w-auto"
            data-testid="button-cancel-removal"
          >
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={handleSubmit}
            disabled={!selectedReason || removeMutation.isPending}
            className="w-full sm:w-auto"
            data-testid="button-confirm-removal"
          >
            {removeMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin mr-2" />
            ) : (
              <Trash2 className="h-4 w-4 mr-2" />
            )}
            Remove Property
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}