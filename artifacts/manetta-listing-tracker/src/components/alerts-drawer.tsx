import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Bell, Plus, Trash2, AlertCircle, DollarSign, MapPin, TrendingDown, Home, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import { Checkbox } from "@/components/ui/checkbox";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
  DrawerFooter,
} from "@/components/ui/drawer";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { NJ_TOWNS, type NJTown, type SearchAlert } from "@shared/schema";

const formatPrice = (price: number) => {
  if (price >= 1000000) {
    return `$${(price / 1000000).toFixed(1)}M`;
  }
  return `$${(price / 1000).toFixed(0)}K`;
};

interface AlertFormData {
  name: string;
  alertType: string;
  towns: NJTown[];
  minPrice: number;
  maxPrice: number;
  minProfit: number;
  priceDropThreshold: number;
}

const defaultFormData: AlertFormData = {
  name: "",
  alertType: "both",
  towns: [],
  minPrice: 0,
  maxPrice: 3000000,
  minProfit: 0,
  priceDropThreshold: 5,
};

interface AlertNotification {
  id: string;
  alertId: string;
  listingId: string;
  notificationType: string;
  message: string;
  priceChange: number | null;
  isRead: number;
  createdAt: string;
}

export function AlertsDrawer() {
  const [isOpen, setIsOpen] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [activeTab, setActiveTab] = useState<"alerts" | "notifications">("alerts");
  const [formData, setFormData] = useState<AlertFormData>(defaultFormData);
  const { toast } = useToast();

  const { data: alertsData, isLoading } = useQuery<{ alerts: SearchAlert[] }>({
    queryKey: ["/api/alerts"],
    queryFn: async () => {
      const response = await fetch("/api/alerts");
      if (!response.ok) throw new Error("Failed to fetch alerts");
      return response.json();
    },
  });

  const { data: notificationsData } = useQuery<{ notifications: AlertNotification[]; unreadCount: number }>({
    queryKey: ["/api/notifications"],
    queryFn: async () => {
      const response = await fetch("/api/notifications");
      if (!response.ok) throw new Error("Failed to fetch notifications");
      return response.json();
    },
  });

  const createAlertMutation = useMutation({
    mutationFn: async (data: AlertFormData) => {
      return apiRequest("POST", "/api/alerts", {
        name: data.name,
        alertType: data.alertType,
        isActive: 1,
        towns: data.towns.length > 0 ? JSON.stringify(data.towns) : null,
        minPrice: data.minPrice > 0 ? data.minPrice : null,
        maxPrice: data.maxPrice < 3000000 ? data.maxPrice : null,
        minProfit: data.minProfit > 0 ? data.minProfit : null,
        priceDropThreshold: data.priceDropThreshold,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/alerts"] });
      setFormData(defaultFormData);
      setIsCreating(false);
      toast({
        title: "Alert Created",
        description: "Your search alert has been created successfully.",
      });
    },
    onError: () => {
      toast({
        title: "Error",
        description: "Failed to create alert. Please try again.",
        variant: "destructive",
      });
    },
  });

  const deleteAlertMutation = useMutation({
    mutationFn: async (id: string) => {
      return apiRequest("DELETE", `/api/alerts/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/alerts"] });
      toast({
        title: "Alert Deleted",
        description: "Your search alert has been removed.",
      });
    },
  });

  const toggleAlertMutation = useMutation({
    mutationFn: async ({ id, isActive }: { id: string; isActive: number }) => {
      return apiRequest("PATCH", `/api/alerts/${id}`, { isActive });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/alerts"] });
    },
  });

  const markAllReadMutation = useMutation({
    mutationFn: async () => {
      return apiRequest("POST", "/api/notifications/read-all");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/notifications"] });
    },
  });

  const handleTownToggle = (town: NJTown) => {
    setFormData(prev => ({
      ...prev,
      towns: prev.towns.includes(town)
        ? prev.towns.filter(t => t !== town)
        : [...prev.towns, town],
    }));
  };

  const handleSubmit = () => {
    if (!formData.name.trim()) {
      toast({
        title: "Name Required",
        description: "Please enter a name for your alert.",
        variant: "destructive",
      });
      return;
    }
    createAlertMutation.mutate(formData);
  };

  const unreadCount = notificationsData?.unreadCount || 0;
  const alerts = alertsData?.alerts || [];
  const notifications = notificationsData?.notifications || [];

  return (
    <Drawer open={isOpen} onOpenChange={setIsOpen}>
      <DrawerTrigger asChild>
        <Button variant="outline" size="default" className="relative gap-2" data-testid="button-alerts">
          <Bell className="h-4 w-4" />
          <span className="hidden sm:inline">Alerts</span>
          {unreadCount > 0 && (
            <Badge variant="destructive" className="absolute -top-1 -right-1 h-5 w-5 flex items-center justify-center p-0 text-xs">
              {unreadCount > 9 ? "9+" : unreadCount}
            </Badge>
          )}
        </Button>
      </DrawerTrigger>
      <DrawerContent className="max-h-[85vh]">
        <DrawerHeader className="pb-2">
          <DrawerTitle className="flex items-center gap-2">
            <Bell className="h-5 w-5" />
            Alerts & Notifications
          </DrawerTitle>
        </DrawerHeader>

        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as "alerts" | "notifications")} className="flex-1 px-4">
          <TabsList className="grid w-full grid-cols-2 mb-4">
            <TabsTrigger value="alerts" data-testid="tab-alerts">My Alerts</TabsTrigger>
            <TabsTrigger value="notifications" className="relative gap-1" data-testid="tab-notifications">
              Notifications
              {unreadCount > 0 && (
                <Badge variant="destructive" className="h-5 px-1.5 text-xs">
                  {unreadCount}
                </Badge>
              )}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="alerts" className="mt-0">
            <ScrollArea className="h-[55vh]">
              {isCreating ? (
                <div className="space-y-4 pr-3">
                  <div className="space-y-2">
                    <Label htmlFor="alert-name">Alert Name</Label>
                    <Input
                      id="alert-name"
                      placeholder="e.g., Short Hills Teardowns"
                      value={formData.name}
                      onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
                      data-testid="input-alert-name"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label>Alert Type</Label>
                    <Select
                      value={formData.alertType}
                      onValueChange={(value) => setFormData(prev => ({ ...prev, alertType: value }))}
                    >
                      <SelectTrigger data-testid="select-alert-type">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="new_listing">New Listings Only</SelectItem>
                        <SelectItem value="price_drop">Price Drops Only</SelectItem>
                        <SelectItem value="both">Both</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label className="flex items-center gap-2">
                      <MapPin className="h-4 w-4" />
                      Towns (optional)
                    </Label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-32 overflow-y-auto p-2 border rounded-md">
                      {NJ_TOWNS.map((town) => (
                        <div key={town} className="flex items-center gap-2">
                          <Checkbox
                            id={`alert-town-${town}`}
                            checked={formData.towns.includes(town)}
                            onCheckedChange={() => handleTownToggle(town)}
                          />
                          <label htmlFor={`alert-town-${town}`} className="text-sm cursor-pointer">
                            {town}
                          </label>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label className="flex items-center gap-2">
                      <DollarSign className="h-4 w-4" />
                      Price Range
                    </Label>
                    <div className="px-2">
                      <Slider
                        min={0}
                        max={3000000}
                        step={50000}
                        value={[formData.minPrice, formData.maxPrice]}
                        onValueChange={([min, max]) => setFormData(prev => ({ ...prev, minPrice: min, maxPrice: max }))}
                      />
                      <div className="flex justify-between text-sm text-muted-foreground mt-1">
                        <span>{formatPrice(formData.minPrice)}</span>
                        <span>{formatPrice(formData.maxPrice)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label>Minimum Profit Potential</Label>
                    <div className="px-2">
                      <Slider
                        min={0}
                        max={1000000}
                        step={25000}
                        value={[formData.minProfit]}
                        onValueChange={([value]) => setFormData(prev => ({ ...prev, minProfit: value }))}
                      />
                      <div className="text-sm text-muted-foreground mt-1">
                        {formData.minProfit === 0 ? "No minimum" : formatPrice(formData.minProfit)}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label>Price Drop Threshold (%)</Label>
                    <div className="px-2">
                      <Slider
                        min={1}
                        max={30}
                        step={1}
                        value={[formData.priceDropThreshold]}
                        onValueChange={([value]) => setFormData(prev => ({ ...prev, priceDropThreshold: value }))}
                      />
                      <div className="text-sm text-muted-foreground mt-1">
                        Notify when price drops by {formData.priceDropThreshold}% or more
                      </div>
                    </div>
                  </div>

                  <DrawerFooter className="px-0">
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        onClick={() => {
                          setIsCreating(false);
                          setFormData(defaultFormData);
                        }}
                        data-testid="button-cancel-alert"
                      >
                        Cancel
                      </Button>
                      <Button
                        onClick={handleSubmit}
                        disabled={createAlertMutation.isPending}
                        data-testid="button-save-alert"
                      >
                        {createAlertMutation.isPending ? "Saving..." : "Save Alert"}
                      </Button>
                    </div>
                  </DrawerFooter>
                </div>
              ) : (
                <div className="space-y-3 pr-3">
                  <div className="flex justify-end">
                    <Button onClick={() => setIsCreating(true)} size="sm" className="gap-1" data-testid="button-create-alert">
                      <Plus className="h-4 w-4" />
                      New Alert
                    </Button>
                  </div>
                  
                  {isLoading ? (
                    <div className="text-center text-muted-foreground py-8">Loading alerts...</div>
                  ) : alerts.length === 0 ? (
                    <div className="text-center py-8">
                      <AlertCircle className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                      <h3 className="font-medium mb-2">No Alerts Set Up</h3>
                      <p className="text-sm text-muted-foreground mb-4">
                        Create alerts to get notified when new listings match your criteria or prices drop.
                      </p>
                    </div>
                  ) : (
                    alerts.map((alert) => {
                      const towns = alert.towns ? JSON.parse(alert.towns) : [];
                      return (
                        <Card key={alert.id} className={alert.isActive === 0 ? "opacity-60" : ""} data-testid={`card-alert-${alert.id}`}>
                          <CardHeader className="pb-2">
                            <div className="flex items-center justify-between gap-2">
                              <CardTitle className="text-base">{alert.name}</CardTitle>
                              <div className="flex items-center gap-2">
                                <Switch
                                  checked={alert.isActive === 1}
                                  onCheckedChange={(checked) =>
                                    toggleAlertMutation.mutate({ id: alert.id, isActive: checked ? 1 : 0 })
                                  }
                                  data-testid={`switch-alert-${alert.id}`}
                                />
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => deleteAlertMutation.mutate(alert.id)}
                                  data-testid={`button-delete-alert-${alert.id}`}
                                >
                                  <Trash2 className="h-4 w-4 text-muted-foreground" />
                                </Button>
                              </div>
                            </div>
                          </CardHeader>
                          <CardContent className="pb-3">
                            <div className="flex flex-wrap gap-1 text-sm">
                              <Badge variant="secondary">
                                {alert.alertType === "new_listing" ? "New Listings" :
                                 alert.alertType === "price_drop" ? "Price Drops" : "Both"}
                              </Badge>
                              {towns.length > 0 && (
                                <Badge variant="outline">
                                  {towns.length} {towns.length === 1 ? "town" : "towns"}
                                </Badge>
                              )}
                              {alert.minPrice && (
                                <Badge variant="outline">Min {formatPrice(alert.minPrice)}</Badge>
                              )}
                              {alert.maxPrice && (
                                <Badge variant="outline">Max {formatPrice(alert.maxPrice)}</Badge>
                              )}
                              {alert.minProfit && (
                                <Badge variant="outline">Profit {formatPrice(alert.minProfit)}+</Badge>
                              )}
                              {alert.priceDropThreshold && (
                                <Badge variant="outline">{alert.priceDropThreshold}% drop</Badge>
                              )}
                            </div>
                          </CardContent>
                        </Card>
                      );
                    })
                  )}
                </div>
              )}
            </ScrollArea>
          </TabsContent>

          <TabsContent value="notifications" className="mt-0">
            <ScrollArea className="h-[55vh]">
              <div className="space-y-3 pr-3">
                {unreadCount > 0 && (
                  <div className="flex justify-end">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => markAllReadMutation.mutate()}
                      disabled={markAllReadMutation.isPending}
                      className="gap-1"
                      data-testid="button-mark-all-read"
                    >
                      <Check className="h-4 w-4" />
                      Mark all read
                    </Button>
                  </div>
                )}

                {notifications.length === 0 ? (
                  <div className="text-center py-8">
                    <Bell className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                    <h3 className="font-medium mb-2">No Notifications</h3>
                    <p className="text-sm text-muted-foreground">
                      You'll see notifications here when listings match your alerts or prices change.
                    </p>
                  </div>
                ) : (
                  notifications.map((notification) => (
                    <Card
                      key={notification.id}
                      className={notification.isRead === 0 ? "border-primary/50" : "opacity-70"}
                      data-testid={`card-notification-${notification.id}`}
                    >
                      <CardContent className="py-3">
                        <div className="flex items-start gap-3">
                          {notification.notificationType === "price_drop" ? (
                            <TrendingDown className="h-5 w-5 text-green-600 mt-0.5" />
                          ) : (
                            <Home className="h-5 w-5 text-blue-600 mt-0.5" />
                          )}
                          <div className="flex-1 min-w-0">
                            <p className="text-sm">{notification.message}</p>
                            {notification.priceChange && (
                              <Badge variant="secondary" className="mt-1 text-green-700">
                                -{Math.abs(notification.priceChange)}%
                              </Badge>
                            )}
                            <p className="text-xs text-muted-foreground mt-1">
                              {new Date(notification.createdAt).toLocaleDateString()}
                            </p>
                          </div>
                          {notification.isRead === 0 && (
                            <div className="h-2 w-2 rounded-full bg-primary flex-shrink-0 mt-2" />
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  ))
                )}
              </div>
            </ScrollArea>
          </TabsContent>
        </Tabs>
      </DrawerContent>
    </Drawer>
  );
}