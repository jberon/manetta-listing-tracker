import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { GraduationCap, Link as LinkIcon, Send, Check, AlertCircle, Clock, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { type TrainingSample } from "@shared/schema";

interface TrainingSamplesResponse {
  samples: TrainingSample[];
}

export function TrainingDrawer() {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [feedback, setFeedback] = useState("");
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: samplesData, isLoading: samplesLoading } = useQuery<TrainingSamplesResponse>({
    queryKey: ["/api/training"],
    enabled: open,
  });

  const submitMutation = useMutation({
    mutationFn: async (data: { url: string; userFeedback?: string }) => {
      return apiRequest("POST", "/api/training", data);
    },
    onSuccess: () => {
      toast({
        title: "Property Submitted",
        description: "We'll analyze why this property was excluded and find similar opportunities.",
      });
      setUrl("");
      setFeedback("");
      queryClient.invalidateQueries({ queryKey: ["/api/training"] });
    },
    onError: (error: Error) => {
      toast({
        title: "Submission Failed",
        description: error.message || "Please try again.",
        variant: "destructive",
      });
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;
    submitMutation.mutate({ url: url.trim(), userFeedback: feedback.trim() || undefined });
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "pending":
        return <Badge variant="secondary" className="text-xs"><Clock className="h-3 w-3 mr-1" /> Pending</Badge>;
      case "analyzed":
        return <Badge variant="default" className="text-xs"><Check className="h-3 w-3 mr-1" /> Analyzed</Badge>;
      case "excluded":
        return <Badge variant="outline" className="text-xs"><AlertCircle className="h-3 w-3 mr-1" /> Excluded</Badge>;
      default:
        return <Badge variant="secondary" className="text-xs">{status}</Badge>;
    }
  };

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="outline" className="sm:w-auto sm:px-3" data-testid="button-training">
          <GraduationCap className="h-4 w-4" />
          <span className="hidden sm:inline">Train</span>
        </Button>
      </SheetTrigger>
      <SheetContent className="w-full sm:w-[400px] md:w-[540px] overflow-y-auto">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            <GraduationCap className="h-5 w-5" />
            Train the Algorithm
          </SheetTitle>
          <SheetDescription>
            Submit property URLs that you think should be included. We'll analyze why they were excluded and improve our filters.
          </SheetDescription>
        </SheetHeader>

        <div className="mt-6 space-y-6">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="property-url">Property URL</Label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <LinkIcon className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="property-url"
                    type="url"
                    placeholder="https://www.redfin.com/NJ/..."
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    className="pl-10"
                    data-testid="input-training-url"
                  />
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                Paste a Redfin, Zillow, or other property listing URL
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="feedback">Why should this be included? (Optional)</Label>
              <Textarea
                id="feedback"
                placeholder="e.g., This is clearly a teardown candidate, dated 1960s home on large lot..."
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                className="min-h-[80px]"
                data-testid="input-training-feedback"
              />
            </div>

            <Button 
              type="submit" 
              disabled={!url.trim() || submitMutation.isPending}
              className="w-full"
              data-testid="button-submit-training"
            >
              {submitMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Submitting...
                </>
              ) : (
                <>
                  <Send className="h-4 w-4 mr-2" />
                  Submit for Analysis
                </>
              )}
            </Button>
          </form>

          {samplesData && samplesData.samples.length > 0 && (
            <div className="space-y-3">
              <h4 className="font-medium text-sm">Recent Submissions</h4>
              <div className="space-y-2 max-h-[300px] overflow-y-auto">
                {samplesData.samples.slice(0, 10).map((sample) => (
                  <div 
                    key={sample.id} 
                    className="p-3 bg-muted/30 rounded-md space-y-2"
                    data-testid={`training-sample-${sample.id}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <a 
                        href={sample.url} 
                        target="_blank" 
                        rel="noopener noreferrer"
                        className="text-sm text-primary hover:underline truncate flex-1"
                      >
                        {sample.address || sample.url}
                      </a>
                      {getStatusBadge(sample.status)}
                    </div>
                    {sample.town && (
                      <p className="text-xs text-muted-foreground">{sample.town}</p>
                    )}
                    {sample.exclusionReasons && (
                      <p className="text-xs text-muted-foreground">
                        <span className="font-medium">Exclusion reasons:</span> {sample.exclusionReasons}
                      </p>
                    )}
                    {sample.userFeedback && (
                      <p className="text-xs text-muted-foreground italic">
                        "{sample.userFeedback}"
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {samplesLoading && (
            <div className="flex items-center justify-center py-4">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          )}

          {samplesData?.samples.length === 0 && !samplesLoading && (
            <div className="text-center py-4 text-sm text-muted-foreground">
              No submissions yet. Be the first to help improve the algorithm!
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
