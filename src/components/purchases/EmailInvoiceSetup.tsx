import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Mail, Copy, ExternalLink } from "lucide-react";
import { toast } from "sonner";

export function EmailInvoiceSetup() {
  const [webhookUrl, setWebhookUrl] = useState("");
  const webhookEndpoint = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/receive-invoice-email`;

  const copyEndpoint = () => {
    navigator.clipboard.writeText(webhookEndpoint);
    toast.success("Webhook URL copied to clipboard");
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-medium flex items-center gap-2">
          <Mail className="h-4 w-4 text-primary" />
          Email-to-Invoice Automation
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Forward supplier invoices to an email address and they'll be automatically added as purchases.
          Set this up using <strong>Zapier</strong> or <strong>Make</strong>.
        </p>

        <div className="rounded-lg bg-muted/50 p-4 space-y-3">
          <h4 className="text-sm font-medium">Setup Instructions</h4>
          <ol className="text-sm text-muted-foreground space-y-2 list-decimal list-inside">
            <li>Create a new Zap/Scenario in <strong>Zapier</strong> or <strong>Make</strong></li>
            <li>
              <strong>Trigger:</strong> "Email by Zapier" (or Gmail/Outlook) — set up a forwarding address
            </li>
            <li>
              <strong>Action 1 (optional):</strong> Use AI (ChatGPT/Claude) to extract invoice data from the email/attachment
            </li>
            <li>
              <strong>Action 2:</strong> Send a POST request to the webhook URL below with the extracted data
            </li>
          </ol>
        </div>

        <div>
          <Label className="text-xs">Webhook Endpoint (POST)</Label>
          <div className="flex gap-2 mt-1">
            <Input value={webhookEndpoint} readOnly className="text-xs font-mono" />
            <Button variant="outline" size="icon" onClick={copyEndpoint}>
              <Copy className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <div className="rounded-lg bg-muted/50 p-4">
          <Label className="text-xs mb-2 block">Expected JSON Payload</Label>
          <pre className="text-xs font-mono text-muted-foreground whitespace-pre-wrap">
{`{
  "supplier_name": "BC Catering",
  "invoice_date": "2026-03-03",
  "total_amount": 1500,
  "vat_amount": 375,
  "category": "Fish",
  "location": "gaia-aarhus",
  "invoice_number": "INV-2026-001",
  "notes": "Weekly fish delivery"
}`}
          </pre>
        </div>

        <div className="flex items-center gap-2">
          <Badge variant="outline" className="text-xs">
            Supports: Zapier, Make, n8n, custom scripts
          </Badge>
          <a
            href="https://zapier.com/apps/webhook/integrations"
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-primary hover:underline flex items-center gap-1"
          >
            Zapier Webhooks <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </CardContent>
    </Card>
  );
}
