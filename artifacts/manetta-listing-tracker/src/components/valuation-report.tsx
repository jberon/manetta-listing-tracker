import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { 
  TrendingUp, 
  TrendingDown, 
  Minus, 
  AlertTriangle, 
  CheckCircle, 
  XCircle,
  ChevronDown,
  DollarSign,
  Calendar,
  Target,
  BarChart3,
  ExternalLink,
  FileText
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import type { ValuationReport } from "@shared/schema";
import { useState } from "react";
import { formatCurrency, formatPercent } from "@shared/valuation";

interface ValuationReportCardProps {
  listingId: string;
}

function RiskBadge({ level }: { level: "low" | "medium" | "high" }) {
  const variants = {
    low: { className: "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200", label: "Low Risk" },
    medium: { className: "bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200", label: "Medium Risk" },
    high: { className: "bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200", label: "High Risk" }
  };
  const variant = variants[level];
  return <Badge className={variant.className} data-testid={`badge-risk-${level}`}>{variant.label}</Badge>;
}

function RecommendationBadge({ action }: { action: "strong_buy" | "buy" | "hold" | "pass" }) {
  const variants = {
    strong_buy: { className: "bg-green-600 text-white dark:bg-green-700", label: "Strong Buy", icon: CheckCircle },
    buy: { className: "bg-green-500 text-white dark:bg-green-600", label: "Buy", icon: CheckCircle },
    hold: { className: "bg-yellow-500 text-white dark:bg-yellow-600", label: "Hold", icon: Minus },
    pass: { className: "bg-red-500 text-white dark:bg-red-600", label: "Pass", icon: XCircle }
  };
  const variant = variants[action];
  const Icon = variant.icon;
  return (
    <Badge className={`${variant.className} gap-1`} data-testid={`badge-recommendation-${action}`}>
      <Icon className="w-3 h-3" />
      {variant.label}
    </Badge>
  );
}

function TrendIcon({ direction }: { direction: "appreciating" | "stable" | "declining" }) {
  if (direction === "appreciating") return <TrendingUp className="w-4 h-4 text-green-500" />;
  if (direction === "declining") return <TrendingDown className="w-4 h-4 text-red-500" />;
  return <Minus className="w-4 h-4 text-muted-foreground" />;
}

function ImpactBadge({ impact }: { impact: "positive" | "neutral" | "negative" }) {
  if (impact === "positive") return <Badge variant="outline" className="text-green-600 border-green-300 dark:text-green-400 dark:border-green-700" data-testid="badge-impact-positive">Positive</Badge>;
  if (impact === "negative") return <Badge variant="outline" className="text-red-600 border-red-300 dark:text-red-400 dark:border-red-700" data-testid="badge-impact-negative">Negative</Badge>;
  return <Badge variant="outline" className="text-muted-foreground" data-testid="badge-impact-neutral">Neutral</Badge>;
}

export function ValuationReportCard({ listingId }: ValuationReportCardProps) {
  const [scenariosOpen, setScenariosOpen] = useState(false);
  const [riskFactorsOpen, setRiskFactorsOpen] = useState(false);
  const [comparablesOpen, setComparablesOpen] = useState(false);

  const { data: report, isLoading, error } = useQuery<ValuationReport>({
    queryKey: ['/api/listings', listingId, 'valuation-report'],
    queryFn: async () => {
      const response = await fetch(`/api/listings/${listingId}/valuation-report`);
      if (!response.ok) throw new Error("Failed to fetch valuation report");
      return response.json();
    },
  });

  if (isLoading) {
    return (
      <Card data-testid="card-valuation-loading">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileText className="w-5 h-5" />
            Valuation Report
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-24 w-full" />
        </CardContent>
      </Card>
    );
  }

  if (error || !report) {
    return (
      <Card data-testid="card-valuation-error">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileText className="w-5 h-5" />
            Valuation Report
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-2 text-muted-foreground">
            <AlertTriangle className="w-4 h-4" />
            <span>Unable to generate valuation report</span>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card data-testid="card-valuation-report">
      <CardHeader>
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <CardTitle className="flex items-center gap-2">
            <FileText className="w-5 h-5" />
            Automated Valuation Report
          </CardTitle>
          <div className="flex items-center gap-2 flex-wrap">
            <RecommendationBadge action={report.recommendation.action} />
            <RiskBadge level={report.predictiveAnalytics.riskLevel} />
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="p-4 rounded-md bg-muted/50">
          <div className="flex items-center gap-2 mb-2">
            <Target className="w-4 h-4 text-primary" />
            <span className="font-medium">Recommendation</span>
            <Badge variant="secondary" className="ml-auto">
              {report.recommendation.confidence}% Confidence
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground mb-3">{report.recommendation.summary}</p>
          <div className="flex flex-wrap gap-2">
            {report.recommendation.keyPoints.map((point, i) => (
              <Badge key={i} variant="outline" className="text-xs">{point}</Badge>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="text-center p-3 rounded-md bg-muted/30">
            <div className={report.investmentAnalysis.profitPotential > 0 ? "text-2xl font-bold text-green-600" : "text-sm font-semibold text-muted-foreground"}>
              {report.investmentAnalysis.profitPotential > 0
                ? formatCurrency(report.investmentAnalysis.profitPotential)
                : "Not financially viable"}
            </div>
            <div className="text-xs text-muted-foreground">
              {report.investmentAnalysis.profitPotential > 0 ? "Profit Potential" : "Financial Screen"}
            </div>
          </div>
          <div className="text-center p-3 rounded-md bg-muted/30">
            <div className="text-2xl font-bold">
              {report.investmentAnalysis.profitMarginPct > 0
                ? formatPercent(report.investmentAnalysis.profitMarginPct)
                : "—"}
            </div>
            <div className="text-xs text-muted-foreground">
              {report.investmentAnalysis.profitMarginPct > 0 ? "Profit Margin" : "Below target"}
            </div>
          </div>
          <div className="text-center p-3 rounded-md bg-muted/30">
            <div className="text-2xl font-bold">
              {report.predictiveAnalytics.riskScore}/10
            </div>
            <div className="text-xs text-muted-foreground">Risk Score</div>
          </div>
          <div className="text-center p-3 rounded-md bg-muted/30">
            <div className="text-2xl font-bold flex items-center justify-center gap-1">
              <TrendIcon direction={report.predictiveAnalytics.marketTrendDirection} />
              {formatPercent(report.predictiveAnalytics.annualizedAppreciationRate)}
            </div>
            <div className="text-xs text-muted-foreground">Annual Trend</div>
          </div>
        </div>

        <div className="space-y-2">
          <h4 className="font-medium flex items-center gap-2">
            <BarChart3 className="w-4 h-4" />
            Predictive Analytics
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-3 rounded-md border">
              <div className="text-sm text-muted-foreground mb-1">6-Month Projected Value</div>
              <div className="text-lg font-semibold">{formatCurrency(report.predictiveAnalytics.projectedSaleValue6Mo)}</div>
            </div>
            <div className="p-3 rounded-md border">
              <div className="text-sm text-muted-foreground mb-1">12-Month Projected Value</div>
              <div className="text-lg font-semibold">{formatCurrency(report.predictiveAnalytics.projectedSaleValue12Mo)}</div>
            </div>
            <div className="p-3 rounded-md border">
              <div className="text-sm text-muted-foreground mb-1">Recommended Hold Period</div>
              <div className="text-lg font-semibold">{report.predictiveAnalytics.recommendedHoldPeriod} months</div>
            </div>
            <div className="p-3 rounded-md border">
              <div className="text-sm text-muted-foreground mb-1">Optimal Sale Window</div>
              <div className="text-lg font-semibold">
                {new Date(report.predictiveAnalytics.optimalSaleWindow.start).toLocaleDateString()} - {new Date(report.predictiveAnalytics.optimalSaleWindow.end).toLocaleDateString()}
              </div>
            </div>
          </div>
        </div>

        <Collapsible open={scenariosOpen} onOpenChange={setScenariosOpen}>
          <CollapsibleTrigger asChild>
            <Button variant="ghost" className="w-full justify-between" data-testid="button-toggle-scenarios">
              <span className="flex items-center gap-2">
                <DollarSign className="w-4 h-4" />
                Investment Scenarios ({report.predictiveAnalytics.scenarios.length})
              </span>
              <ChevronDown className={`w-4 h-4 transition-transform ${scenariosOpen ? "rotate-180" : ""}`} />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="space-y-3 pt-2">
            {report.predictiveAnalytics.scenarios.map((scenario, i) => (
              <div key={i} className="p-3 rounded-md border">
                <div className="flex items-center justify-between mb-2">
                  <span className="font-medium">{scenario.name}</span>
                  <Badge variant={scenario.roi >= 20 ? "default" : scenario.roi >= 10 ? "secondary" : "outline"}>
                    {scenario.roi}% ROI
                  </Badge>
                </div>
                <p className="text-sm text-muted-foreground mb-2">{scenario.description}</p>
                <div className="grid grid-cols-3 gap-2 text-sm">
                  <div>
                    <div className="text-muted-foreground">Cost</div>
                    <div className="font-medium">{formatCurrency(scenario.projectCost)}</div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">Sale Value</div>
                    <div className="font-medium">{formatCurrency(scenario.saleValue)}</div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">Profit</div>
                    <div className={`font-medium ${scenario.profit >= 0 ? "text-green-600" : "text-red-600"}`}>
                      {formatCurrency(scenario.profit)}
                    </div>
                  </div>
                </div>
                <div className="mt-2 text-xs text-muted-foreground flex items-center gap-1">
                  <Calendar className="w-3 h-3" />
                  Timeline: {scenario.timeline}
                </div>
              </div>
            ))}
          </CollapsibleContent>
        </Collapsible>

        <Collapsible open={riskFactorsOpen} onOpenChange={setRiskFactorsOpen}>
          <CollapsibleTrigger asChild>
            <Button variant="ghost" className="w-full justify-between" data-testid="button-toggle-risk-factors">
              <span className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4" />
                Risk Factors ({report.predictiveAnalytics.riskFactors.length})
              </span>
              <ChevronDown className={`w-4 h-4 transition-transform ${riskFactorsOpen ? "rotate-180" : ""}`} />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="space-y-2 pt-2">
            {report.predictiveAnalytics.riskFactors.map((factor, i) => (
              <div key={i} className="p-3 rounded-md border flex items-start gap-3">
                <ImpactBadge impact={factor.impact} />
                <div className="flex-1">
                  <div className="font-medium text-sm">{factor.factor}</div>
                  <div className="text-sm text-muted-foreground">{factor.description}</div>
                </div>
              </div>
            ))}
          </CollapsibleContent>
        </Collapsible>

        <Collapsible open={comparablesOpen} onOpenChange={setComparablesOpen}>
          <CollapsibleTrigger asChild>
            <Button variant="ghost" className="w-full justify-between" data-testid="button-toggle-comparables">
              <span className="flex items-center gap-2">
                <BarChart3 className="w-4 h-4" />
                Recent Comparables ({report.comparables.length})
              </span>
              <ChevronDown className={`w-4 h-4 transition-transform ${comparablesOpen ? "rotate-180" : ""}`} />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="space-y-2 pt-2">
            {report.comparables.map((comp, i) => (
              <div key={i} className="p-3 rounded-md border">
                <div className="flex items-center justify-between mb-1 gap-2 flex-wrap">
                  {comp.url ? (
                    <a 
                      href={comp.url} 
                      target="_blank" 
                      rel="noopener noreferrer"
                      className="font-medium text-sm text-primary hover:underline flex items-center gap-1"
                    >
                      {comp.address}
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  ) : (
                    <span className="font-medium text-sm">{comp.address}</span>
                  )}
                  <Badge variant={comp.similarity === "high" ? "default" : comp.similarity === "medium" ? "secondary" : "outline"}>
                    {comp.similarity} similarity
                  </Badge>
                </div>
                <div className="grid grid-cols-3 gap-2 text-sm">
                  <div>
                    <span className="text-muted-foreground">Price: </span>
                    <span className="font-medium">{formatCurrency(comp.price)}</span>
                  </div>
                  {comp.sqft && (
                    <div>
                      <span className="text-muted-foreground">Sqft: </span>
                      <span className="font-medium">{comp.sqft.toLocaleString()}</span>
                    </div>
                  )}
                  <div>
                    <span className="text-muted-foreground">Sold: </span>
                    <span className="font-medium">{comp.soldDate}</span>
                  </div>
                </div>
              </div>
            ))}
          </CollapsibleContent>
        </Collapsible>

        <div className="pt-4 border-t">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
            <div>
              <div className="text-muted-foreground">Town Avg Price</div>
              <div className="font-medium">{formatCurrency(report.marketContext.townAvgPrice)}</div>
            </div>
            <div>
              <div className="text-muted-foreground">Town Avg $/sqft</div>
              <div className="font-medium">{formatCurrency(report.marketContext.townAvgPricePerSqft)}</div>
            </div>
            <div>
              <div className="text-muted-foreground">12-Mo Price Change</div>
              <div className={`font-medium ${report.marketContext.priceChange12Mo >= 0 ? "text-green-600" : "text-red-600"}`}>
                {report.marketContext.priceChange12Mo >= 0 ? "+" : ""}{formatPercent(report.marketContext.priceChange12Mo)}
              </div>
            </div>
            <div>
              <div className="text-muted-foreground">Sales (12 Mo)</div>
              <div className="font-medium">{report.marketContext.totalSalesLast12Mo}</div>
            </div>
          </div>
        </div>

        <div className="text-xs text-muted-foreground text-center">
          Report generated {new Date(report.generatedAt).toLocaleString()}
        </div>
      </CardContent>
    </Card>
  );
}
