import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useOrg } from "@/hooks/useOrg";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { Building2, MapPin, Users, Rocket } from "lucide-react";

const STEPS = ["org", "location", "invite", "welcome"] as const;
type Step = (typeof STEPS)[number];

export default function Onboarding() {
  const { user } = useAuth();
  const { refetchOrgs } = useOrg();
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>("org");
  const [loading, setLoading] = useState(false);

  // Org state
  const [orgName, setOrgName] = useState("");
  const [currency, setCurrency] = useState("DKK");
  const [timezone, setTimezone] = useState("Europe/Copenhagen");
  const [orgId, setOrgId] = useState<string | null>(null);

  // Location state
  const [locationName, setLocationName] = useState("");
  const [locationType, setLocationType] = useState("restaurant");

  // Invite state
  const [inviteEmails, setInviteEmails] = useState("");

  const handleCreateOrg = async () => {
    if (!orgName.trim()) {
      toast.error("Please enter your company name");
      return;
    }
    setLoading(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await supabase.functions.invoke("create-org", {
        body: { name: orgName, currency, timezone },
      });
      if (res.error) throw res.error;
      setOrgId(res.data.org.id);
      refetchOrgs();
      setStep("location");
    } catch (e: any) {
      toast.error(e.message || "Failed to create organization");
    } finally {
      setLoading(false);
    }
  };

  const handleAddLocation = async () => {
    if (!locationName.trim() || !orgId) {
      toast.error("Please enter a location name");
      return;
    }
    setLoading(true);
    try {
      const { error } = await supabase.from("locations").insert({
        name: locationName,
        type: locationType,
      });
      if (error) throw error;
      setStep("invite");
    } catch (e: any) {
      toast.error(e.message || "Failed to add location");
    } finally {
      setLoading(false);
    }
  };

  const handleInvite = async () => {
    if (!inviteEmails.trim() || !orgId) {
      setStep("welcome");
      return;
    }
    setLoading(true);
    try {
      const emails = inviteEmails.split(/[,\n]+/).map((e) => e.trim()).filter(Boolean);
      for (const email of emails) {
        await supabase.from("org_invitations").insert({
          org_id: orgId,
          email,
          role: "staff",
          invited_by: user?.id,
        });
      }
      toast.success(`${emails.length} invitation(s) created`);
      setStep("welcome");
    } catch (e: any) {
      toast.error(e.message || "Failed to send invitations");
    } finally {
      setLoading(false);
    }
  };

  const handleFinish = () => {
    refetchOrgs();
    navigate("/");
  };

  const stepIndex = STEPS.indexOf(step);

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-lg">
        {/* Progress bar */}
        <div className="flex gap-2 mb-8">
          {STEPS.map((s, i) => (
            <div
              key={s}
              className={`h-1.5 flex-1 rounded-full transition-colors ${
                i <= stepIndex ? "bg-primary" : "bg-muted"
              }`}
            />
          ))}
        </div>

        {step === "org" && (
          <Card>
            <CardHeader>
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 bg-primary/10 rounded-lg">
                  <Building2 className="h-6 w-6 text-primary" />
                </div>
                <div>
                  <CardTitle>Create your organization</CardTitle>
                  <CardDescription>Tell us about your company</CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="orgName">Company name</Label>
                <Input
                  id="orgName"
                  placeholder="e.g. My Restaurant Group"
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleCreateOrg()}
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Currency</Label>
                  <Select value={currency} onValueChange={setCurrency}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="DKK">DKK (kr)</SelectItem>
                      <SelectItem value="EUR">EUR (€)</SelectItem>
                      <SelectItem value="USD">USD ($)</SelectItem>
                      <SelectItem value="GBP">GBP (£)</SelectItem>
                      <SelectItem value="SEK">SEK (kr)</SelectItem>
                      <SelectItem value="NOK">NOK (kr)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Timezone</Label>
                  <Select value={timezone} onValueChange={setTimezone}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Europe/Copenhagen">Copenhagen</SelectItem>
                      <SelectItem value="Europe/London">London</SelectItem>
                      <SelectItem value="Europe/Berlin">Berlin</SelectItem>
                      <SelectItem value="Europe/Paris">Paris</SelectItem>
                      <SelectItem value="America/New_York">New York</SelectItem>
                      <SelectItem value="America/Los_Angeles">Los Angeles</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <Button onClick={handleCreateOrg} disabled={loading} className="w-full">
                {loading ? "Creating..." : "Continue"}
              </Button>
            </CardContent>
          </Card>
        )}

        {step === "location" && (
          <Card>
            <CardHeader>
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 bg-primary/10 rounded-lg">
                  <MapPin className="h-6 w-6 text-primary" />
                </div>
                <div>
                  <CardTitle>Add your first location</CardTitle>
                  <CardDescription>Where does your team operate?</CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="locationName">Location name</Label>
                <Input
                  id="locationName"
                  placeholder="e.g. Main Street Kitchen"
                  value={locationName}
                  onChange={(e) => setLocationName(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleAddLocation()}
                />
              </div>
              <div className="space-y-2">
                <Label>Type</Label>
                <Select value={locationType} onValueChange={setLocationType}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="restaurant">Restaurant</SelectItem>
                    <SelectItem value="warehouse">Warehouse / Storage</SelectItem>
                    <SelectItem value="festival">Festival / Event</SelectItem>
                    <SelectItem value="food_truck">Food Truck</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => setStep("invite")} className="flex-1">
                  Skip
                </Button>
                <Button onClick={handleAddLocation} disabled={loading} className="flex-1">
                  {loading ? "Adding..." : "Add location"}
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {step === "invite" && (
          <Card>
            <CardHeader>
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 bg-primary/10 rounded-lg">
                  <Users className="h-6 w-6 text-primary" />
                </div>
                <div>
                  <CardTitle>Invite your team</CardTitle>
                  <CardDescription>Add team members by email</CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="emails">Email addresses</Label>
                <textarea
                  id="emails"
                  className="w-full min-h-[100px] rounded-md border border-input bg-background px-3 py-2 text-sm"
                  placeholder={"chef@example.com\nmanager@example.com\nstaff@example.com"}
                  value={inviteEmails}
                  onChange={(e) => setInviteEmails(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Separate emails with commas or new lines
                </p>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => setStep("welcome")} className="flex-1">
                  Skip
                </Button>
                <Button onClick={handleInvite} disabled={loading} className="flex-1">
                  {loading ? "Sending..." : "Send invites"}
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {step === "welcome" && (
          <Card>
            <CardHeader className="text-center">
              <div className="flex justify-center mb-4">
                <div className="p-3 bg-primary/10 rounded-full">
                  <Rocket className="h-8 w-8 text-primary" />
                </div>
              </div>
              <CardTitle className="text-2xl">You're all set! 🎉</CardTitle>
              <CardDescription className="text-base">
                Your organization <strong>{orgName}</strong> is ready. Start managing your operations.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button onClick={handleFinish} className="w-full" size="lg">
                Go to Dashboard
              </Button>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
