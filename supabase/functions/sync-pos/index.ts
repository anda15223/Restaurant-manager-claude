import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

// Location configuration - maps location names to env var names (fallback)
const LOCATIONS = {
  "Gaia Aarhus": {
    tokenEnv: "ONLINEPOS_TOKEN",
    firmaIdEnv: "ONLINEPOS_FIRMAID",
    locationName: "Gaia Aarhus",
  },
  "The Fish Bistro": {
    tokenEnv: "ONLINEPOS_TOKEN_BISTRO",
    firmaIdEnv: "ONLINEPOS_FIRMAID_BISTRO",
    locationName: "The Fish Bistro",
  },
  "The Fish Project Helsingor": {
    tokenEnv: "ONLINEPOS_TOKEN_HELSINGOR",
    firmaIdEnv: "ONLINEPOS_FIRMAID_HELSINGOR",
    locationName: "The Fish Project Helsingor",
  },
  "The Fish Project Zoo": {
    tokenEnv: "ONLINEPOS_TOKEN_ZOO",
    firmaIdEnv: "ONLINEPOS_FIRMAID_ZOO",
    locationName: "The Fish Project Zoo",
  },
  "The Fish Project Reffen": {
    tokenEnv: "ONLINEPOS_TOKEN_REFFEN",
    firmaIdEnv: "ONLINEPOS_FIRMAID_REFFEN",
    locationName: "The Fish Project Reffen",
  },
};

// Helper to fetch API configs from database
async function getDbConfig(supabase: any, location: string, service: string, configKey: string): Promise<string | null> {
  try {
    const { data, error } = await supabase
      .from("api_configurations")
      .select("config_value")
      .eq("location", location)
      .eq("service", service)
      .eq("config_key", configKey)
      .maybeSingle();
    
    if (error || !data) return null;
    return data.config_value;
  } catch {
    return null;
  }
}

// Get OnlinePOS credentials: DB first, then env var fallback
async function getPosCredentials(supabase: any, location: string, config: typeof LOCATIONS[keyof typeof LOCATIONS]): Promise<{ token: string; firmaId: string } | null> {
  // Try DB first
  const dbToken = await getDbConfig(supabase, location, "onlinepos", "token");
  const dbFirmaId = await getDbConfig(supabase, location, "onlinepos", "firma_id");
  
  if (dbToken && dbFirmaId) {
    console.log(`${location}: Using DB credentials`);
    return { token: dbToken, firmaId: dbFirmaId };
  }
  
  // Fallback to env vars
  const envToken = Deno.env.get(config.tokenEnv);
  const envFirmaId = Deno.env.get(config.firmaIdEnv);
  
  if (envToken && envFirmaId) {
    console.log(`${location}: Using env var credentials`);
    return { token: envToken, firmaId: envFirmaId };
  }
  
  return null;
}

// Get legacy POS credentials from DB or env vars
async function getLegacyPosCredentials(supabase: any, location: string, legacyConfig: { tokenEnv: string; firmaIdEnv: string }): Promise<{ token: string; firmaId: string } | null> {
  // Try DB first
  const dbToken = await getDbConfig(supabase, location, "onlinepos", "token_old");
  const dbFirmaId = await getDbConfig(supabase, location, "onlinepos", "firma_id_old");
  
  if (dbToken && dbFirmaId) {
    return { token: dbToken, firmaId: dbFirmaId };
  }
  
  // Fallback to env vars
  const envToken = Deno.env.get(legacyConfig.tokenEnv);
  const envFirmaId = Deno.env.get(legacyConfig.firmaIdEnv);
  
  if (envToken && envFirmaId) {
    return { token: envToken, firmaId: envFirmaId };
  }
  
  return null;
}

interface OnlinePOSSaleLine {
  datetime: string;
  timestamp_pay: string;
  timestamp_order: string;
  orderlineid: number;
  orderid: number;
  chkno: number;
  productid: number;
  productname: string;
  account: string;
  productgroupid: number;
  productgroup: string;
  count: number;
  price: number;
  priceexclvat: number;
  costprice: number;
  paymenttype: string;
  clerk: string;
  pax: number;
  department: string;
  firmaid: number;
  companyname: string;
}

interface SalesExportResponse {
  current_page: number;
  data: OnlinePOSSaleLine[];
  from: number;
  to: number;
  per_page: number;
  next_page_url: string | null;
}

async function fetchAllSalesPages(
  baseUrl: string,
  headers: Record<string, string>,
  fromTimestamp: number,
  toTimestamp: number
): Promise<OnlinePOSSaleLine[]> {
  const allSales: OnlinePOSSaleLine[] = [];
  let currentUrl: string | null = `${baseUrl}/${fromTimestamp}`;
  let pageCount = 0;
  const maxPages = 500; // Increased for year-long syncs

  // Convert timestamps to Date objects for filtering
  const fromDate = new Date(fromTimestamp * 1000);
  const toDate = new Date(toTimestamp * 1000);
  console.log(`Filtering sales between ${fromDate.toISOString()} and ${toDate.toISOString()}`);

  while (currentUrl && pageCount < maxPages) {
    pageCount++;
    console.log(`Fetching page ${pageCount}: ${currentUrl}`);

    const response = await fetch(currentUrl, {
      method: "GET",
      headers,
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error(`OnlinePOS API error: ${response.status} - ${errorText}`);
      throw new Error(`OnlinePOS API error: ${response.status}`);
    }

    const salesData: SalesExportResponse = await response.json();
    console.log(`Page ${pageCount}: received ${salesData.data.length} lines`);

    // Filter sales within the requested time range and add to collection
    let filteredCount = 0;
    let skippedBeforeCount = 0;
    let skippedAfterCount = 0;
    
    // Copenhagen offset: UTC+1 (standard time) or UTC+2 (DST)
    // For simplicity, assume UTC+1 since this is January
    const COPENHAGEN_OFFSET_HOURS = 1;
    
    // Debug: log first few sales datetime values
    if (pageCount === 1 && salesData.data.length > 0) {
      console.log(`Sample sale datetimes from API (first 3):`);
      for (let i = 0; i < Math.min(3, salesData.data.length); i++) {
        const s = salesData.data[i];
        // OnlinePOS returns datetime in Copenhagen local time without timezone indicator
        // Parse as local and convert to UTC by subtracting the offset
        const localDateStr = s.datetime.replace(' ', 'T');
        const localDate = new Date(localDateStr);
        const utcTimestamp = localDate.getTime() / 1000 - (COPENHAGEN_OFFSET_HOURS * 3600);
        console.log(`  Sale ${i}: raw="${s.datetime}", utcTs=${utcTimestamp}`);
      }
      console.log(`  fromTimestamp=${fromTimestamp}, toTimestamp=${toTimestamp}`);
    }
    
    for (const sale of salesData.data) {
      // Parse the sale datetime - OnlinePOS returns Copenhagen local time
      // We need to convert it to UTC for comparison
      const localDateStr = sale.datetime.replace(' ', 'T');
      const localDate = new Date(localDateStr);
      // Subtract Copenhagen offset to get UTC timestamp
      const saleTimestamp = localDate.getTime() / 1000 - (COPENHAGEN_OFFSET_HOURS * 3600);
      
      // Only include sales within the requested range (between fromTimestamp and toTimestamp)
      if (saleTimestamp >= fromTimestamp && saleTimestamp <= toTimestamp) {
        allSales.push(sale);
        filteredCount++;
      } else if (saleTimestamp < fromTimestamp) {
        skippedBeforeCount++;
      } else {
        skippedAfterCount++;
      }
    }
    
    if (skippedBeforeCount > 0 || skippedAfterCount > 0 || filteredCount > 0) {
      console.log(`Page ${pageCount}: kept ${filteredCount}, skipped ${skippedBeforeCount} before range, ${skippedAfterCount} after range`);
    }

    // Get next page URL - but stop if we're getting data past our toTimestamp
    currentUrl = salesData.next_page_url;
    
    // Check if the last item in this page is past our end date - if so, stop fetching
    if (salesData.data.length > 0) {
      const lastSale = salesData.data[salesData.data.length - 1];
      const lastLocalDateStr = lastSale.datetime.replace(' ', 'T');
      const lastLocalDate = new Date(lastLocalDateStr);
      const lastSaleTime = lastLocalDate.getTime() / 1000 - (COPENHAGEN_OFFSET_HOURS * 3600);
      if (lastSaleTime > toTimestamp) {
        console.log("Reached end of requested date range, stopping pagination");
        currentUrl = null;
      }
    }
    
    if (!currentUrl) {
      console.log("No more pages to fetch");
    }
  }

  if (pageCount >= maxPages) {
    console.warn(`Reached maximum page limit (${maxPages}). Some data may be missing.`);
  }

  return allSales;
}

// deno-lint-ignore no-explicit-any
async function syncLocationSales(
  supabase: any,
  token: string,
  firmaId: string,
  locationName: string,
  fromTimestamp: number,
  toTimestamp: number,
  mode: string
): Promise<{ records: number; total: number; lines: number }> {
  console.log(`Syncing sales for ${locationName}...`);

  // Fetch all sales data from OnlinePOS API with pagination
  const apiBaseUrl = "https://api.onlinepos.dk/api/exportSales/v20";
  const headers = {
    "token": token,
    "firmaid": firmaId,
    "Accept": "application/json",
  };

  const allSales = await fetchAllSalesPages(apiBaseUrl, headers, fromTimestamp, toTimestamp);
  console.log(`${locationName}: Total sales lines fetched: ${allSales.length}`);

  // Aggregate sales by date and hour, tracking unique orders
  const salesByDateHour = new Map<string, { amount: number; hour: number; date: string; orderIds: Set<number> }>();
  // Aggregate item-level sales by date + product name
  const itemSalesByDateProduct = new Map<string, { location: string; date: string; posItemName: string; quantity: number; totalPrice: number; productGroup: string }>();

  for (const sale of allSales) {
    const datePart = sale.datetime.split(' ')[0];
    const timePart = sale.datetime.split(' ')[1];
    const saleDate = new Date(sale.datetime);
    const hour = timePart ? parseInt(timePart.split(':')[0], 10) : saleDate.getHours();
    const dateStr = datePart || saleDate.toISOString().split("T")[0];
    const key = `${dateStr}-${hour}`;

    if (!salesByDateHour.has(key)) {
      salesByDateHour.set(key, { amount: 0, hour, date: dateStr, orderIds: new Set() });
    }

    const existing = salesByDateHour.get(key)!;
    existing.amount += sale.price;
    existing.orderIds.add(sale.orderid);

    // Aggregate item-level data
    if (sale.productname) {
      const itemKey = `${dateStr}|${sale.productname}`;
      if (!itemSalesByDateProduct.has(itemKey)) {
        itemSalesByDateProduct.set(itemKey, {
          location: locationName,
          date: dateStr,
          posItemName: sale.productname,
          quantity: 0,
          totalPrice: 0,
          productGroup: sale.productgroup || "",
        });
      }
      const itemEntry = itemSalesByDateProduct.get(itemKey)!;
      itemEntry.quantity += sale.count;
      itemEntry.totalPrice += sale.price;
    }
  }

  console.log(`${locationName}: Aggregated into ${salesByDateHour.size} date-hour buckets, ${itemSalesByDateProduct.size} item-level entries`);

  // Upsert sales data into Supabase
  const salesRecords = Array.from(salesByDateHour.values()).map((record) => ({
    date: record.date,
    hour: record.hour,
    amount: Math.round(record.amount * 100) / 100,
    order_count: record.orderIds.size,
    location: locationName,
  }));

  if (salesRecords.length > 0) {
    // Use upsert for all modes - prevents race conditions and duplicate data
    const BATCH_SIZE = 500;
    let upsertedCount = 0;
    
    for (let i = 0; i < salesRecords.length; i += BATCH_SIZE) {
      const batch = salesRecords.slice(i, i + BATCH_SIZE);
      const { error: upsertError } = await supabase
        .from("sales")
        .upsert(batch, { 
          onConflict: "date,hour,location",
          ignoreDuplicates: false 
        });

      if (upsertError) {
        console.error(`${locationName}: Error upserting batch ${Math.floor(i / BATCH_SIZE) + 1}:`, upsertError);
        throw new Error(`Failed to upsert sales batch: ${upsertError.message}`);
      }
      upsertedCount += batch.length;
      console.log(`${locationName}: Upserted batch ${Math.floor(i / BATCH_SIZE) + 1}: ${upsertedCount}/${salesRecords.length} records`);
    }

    console.log(`${locationName}: Successfully synced ${salesRecords.length} sales records`);
  }

  // Upsert item-level sales into sales_item_lines
  const itemRecords = Array.from(itemSalesByDateProduct.values()).map((item) => ({
    location: item.location,
    date: item.date,
    pos_item_name: item.posItemName,
    quantity: Math.round(item.quantity * 100) / 100,
    unit_price: item.quantity > 0 ? Math.round((item.totalPrice / item.quantity) * 100) / 100 : 0,
    total_price: Math.round(item.totalPrice * 100) / 100,
  }));

  if (itemRecords.length > 0) {
    const BATCH_SIZE = 500;
    for (let i = 0; i < itemRecords.length; i += BATCH_SIZE) {
      const batch = itemRecords.slice(i, i + BATCH_SIZE);
      const { error: itemError } = await supabase
        .from("sales_item_lines")
        .upsert(batch, {
          onConflict: "location,date,pos_item_name",
          ignoreDuplicates: false,
        });

      if (itemError) {
        console.error(`${locationName}: Error upserting item lines:`, itemError);
        // Don't throw — item lines are secondary, don't break main sync
      }
    }
    console.log(`${locationName}: Synced ${itemRecords.length} item-level sales`);
  }

  const totalSales = salesRecords.reduce((sum, r) => sum + r.amount, 0);
  return { records: salesRecords.length, total: totalSales, lines: allSales.length };
}

Deno.serve(async (req) => {
  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    // === AUTHENTICATION CHECK ===
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      console.error("Missing or invalid authorization header");
      return new Response(
        JSON.stringify({ success: false, error: "Unauthorized - missing token" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
    const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY");
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !SUPABASE_SERVICE_ROLE_KEY) {
      console.error("Missing Supabase credentials");
      throw new Error("Supabase credentials not configured");
    }

    // Create client with user's token to verify authentication
    const userSupabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });

    // Verify the JWT token
    const { data: { user: authUser }, error: authError } = await userSupabase.auth.getUser();
    
    if (authError || !authUser) {
      console.error("Invalid token:", authError?.message);
      return new Response(
        JSON.stringify({ success: false, error: "Unauthorized - invalid token" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const userId = authUser.id;
    console.log(`Authenticated user: ${userId}`);

    // Use service role client for database operations (bypasses RLS)
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    // === ROLE CHECK: Only managers and admins can trigger syncs ===
    const { data: userRole } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", userId)
      .maybeSingle();

    const allowedRoles = ["manager", "admin", "super_admin"];
    if (!userRole || !allowedRoles.includes(userRole.role)) {
      console.error(`User ${userId} has role "${userRole?.role || 'none'}" - sync denied`);
      return new Response(
        JSON.stringify({ success: false, error: "Only managers and admins can trigger syncs" }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Get request body for optional parameters
    let syncDate: string | null = null;
    let startDate: string | null = null;
    let endDate: string | null = null;
    let mode: "full" | "today" | "realtime" | "week" | "month" | "year" | "date" | "year-comparison" | "range" = "today";
    let location: string | null = null; // null means sync all locations
    
    if (req.method === "POST") {
      const body = await req.json().catch(() => ({}));
      syncDate = body.date || null;
      // Support both fromDate/toDate and startDate/endDate
      startDate = body.startDate || body.fromDate || null;
      endDate = body.endDate || body.toDate || null;
      mode = body.mode || (startDate && endDate ? "range" : "today");
      location = body.location || null;
    }

    console.log(`Starting OnlinePOS sync - mode: ${mode}, date: ${syncDate || "today"}, startDate: ${startDate || "n/a"}, endDate: ${endDate || "n/a"}, location: ${location || "all"}, triggered by user: ${userId}`);

    // Calculate unix timestamps for the sync period
    const now = new Date();
    let fromTimestamp: number;
    let toTimestamp: number = Math.floor(now.getTime() / 1000);
    
    // Helper to get start of day in Copenhagen timezone
    const getCopenhagenMidnight = (date: Date): Date => {
      const copenhagenOffset = 1;
      const result = new Date(date);
      result.setUTCHours(-copenhagenOffset, 0, 0, 0);
      return result;
    };

    if (mode === "realtime") {
      fromTimestamp = Math.floor((now.getTime() - 30 * 60 * 1000) / 1000);
    } else if (mode === "year-comparison") {
      const lastYearStart = new Date(Date.UTC(now.getUTCFullYear() - 1, 0, 1, 0, 0, 0, 0));
      lastYearStart.setUTCHours(-1, 0, 0, 0);
      fromTimestamp = Math.floor(lastYearStart.getTime() / 1000);
    } else if (mode === "year" || mode === "full") {
      const yearStart = new Date(Date.UTC(now.getUTCFullYear(), 0, 1, 0, 0, 0, 0));
      yearStart.setUTCHours(-1, 0, 0, 0);
      fromTimestamp = Math.floor(yearStart.getTime() / 1000);
    } else if (mode === "month") {
      const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0));
      monthStart.setUTCHours(-1, 0, 0, 0);
      fromTimestamp = Math.floor(monthStart.getTime() / 1000);
    } else if (mode === "week") {
      const weekStart = new Date(now);
      const day = weekStart.getUTCDay();
      const diff = weekStart.getUTCDate() - day + (day === 0 ? -6 : 1);
      weekStart.setUTCDate(diff);
      weekStart.setUTCHours(-1, 0, 0, 0);
      fromTimestamp = Math.floor(weekStart.getTime() / 1000);
    } else if (mode === "date" && syncDate) {
      const dateParts = syncDate.split('-').map(Number);
      const dateStart = new Date(Date.UTC(dateParts[0], dateParts[1] - 1, dateParts[2], 0, 0, 0, 0));
      dateStart.setUTCHours(-1, 0, 0, 0);
      const dateEnd = new Date(Date.UTC(dateParts[0], dateParts[1] - 1, dateParts[2], 23, 59, 59, 999));
      fromTimestamp = Math.floor(dateStart.getTime() / 1000);
      toTimestamp = Math.floor(dateEnd.getTime() / 1000);
    } else if (mode === "range" && startDate && endDate) {
      // Range mode: sync between startDate and endDate (inclusive)
      const startParts = startDate.split('-').map(Number);
      const endParts = endDate.split('-').map(Number);
      const rangeStart = new Date(Date.UTC(startParts[0], startParts[1] - 1, startParts[2], 0, 0, 0, 0));
      rangeStart.setUTCHours(-1, 0, 0, 0);
      const rangeEnd = new Date(Date.UTC(endParts[0], endParts[1] - 1, endParts[2], 23, 59, 59, 999));
      fromTimestamp = Math.floor(rangeStart.getTime() / 1000);
      toTimestamp = Math.floor(rangeEnd.getTime() / 1000);
      console.log(`Range sync from ${startDate} to ${endDate}`);
    } else {
      const copenhagenNow = new Date(now.getTime() + (1 * 60 * 60 * 1000));
      const todayStr = copenhagenNow.toISOString().split('T')[0];
      const dateParts = todayStr.split('-').map(Number);
      const todayStart = new Date(Date.UTC(dateParts[0], dateParts[1] - 1, dateParts[2], 0, 0, 0, 0));
      todayStart.setUTCHours(-1, 0, 0, 0);
      fromTimestamp = Math.floor(todayStart.getTime() / 1000);
    }

    console.log(`Fetching sales from ${new Date(fromTimestamp * 1000).toISOString()} to ${new Date(toTimestamp * 1000).toISOString()}`);

    // Determine which locations to sync
    const locationsToSync: string[] = location 
      ? [location]
      : Object.keys(LOCATIONS);

    const results: Record<string, { records: number; total: number; lines: number }> = {};
    let totalRecords = 0;
    let totalAmount = 0;
    let totalLines = 0;

    // Legacy account configurations: locations that switched POS accounts mid-history
    // Data before the cutoff date comes from the old account, after from the new account
    const LEGACY_ACCOUNTS: Record<string, { tokenEnv: string; firmaIdEnv: string; cutoffDate: string }> = {
      "The Fish Project Reffen": {
        tokenEnv: "ONLINEPOS_TOKEN_REFFEN_OLD",
        firmaIdEnv: "ONLINEPOS_FIRMAID_REFFEN_OLD",
        cutoffDate: "2024-07-01", // Switched mid-2024
      },
      "The Fish Bistro": {
        tokenEnv: "ONLINEPOS_TOKEN_BISTRO_OLD",
        firmaIdEnv: "ONLINEPOS_FIRMAID_BISTRO_OLD",
        cutoffDate: "2024-07-01", // Switched mid-2024
      },
    };

    for (const loc of locationsToSync) {
      const config = LOCATIONS[loc as keyof typeof LOCATIONS];
      if (!config) {
        console.warn(`Unknown location: ${loc}`);
        continue;
      }

      const creds = await getPosCredentials(supabase, loc, config);

      if (!creds) {
        console.warn(`Missing credentials for ${loc}, skipping...`);
        continue;
      }

      try {
        let combinedResult = { records: 0, total: 0, lines: 0 };

        // Check if this location has a legacy account for historical data
        const legacy = LEGACY_ACCOUNTS[loc];
        if (legacy) {
          // Try DB cutoff date first, then hardcoded
          const dbCutoff = await getDbConfig(supabase, loc, "onlinepos", "legacy_cutoff_date");
          const cutoffDate = dbCutoff || legacy.cutoffDate;
          const cutoffTimestamp = Math.floor(new Date(cutoffDate + "T00:00:00Z").getTime() / 1000) - 3600;
          
          // If our sync range includes dates before the cutoff, fetch from old account
          if (fromTimestamp < cutoffTimestamp) {
            const oldCreds = await getLegacyPosCredentials(supabase, loc, legacy);
            
            if (oldCreds) {
              const oldToTimestamp = Math.min(toTimestamp, cutoffTimestamp - 1);
              console.log(`${loc}: Fetching legacy data before ${cutoffDate} from old POS account`);
              
              try {
                const oldResult = await syncLocationSales(
                  supabase, oldCreds.token, oldCreds.firmaId, config.locationName,
                  fromTimestamp, oldToTimestamp, mode
                );
                combinedResult.records += oldResult.records;
                combinedResult.total += oldResult.total;
                combinedResult.lines += oldResult.lines;
              } catch (err) {
                console.error(`${loc}: Error syncing legacy account:`, err);
              }
            } else {
              console.warn(`${loc}: Legacy credentials not found, skipping old account`);
            }
          }

          // Sync from new account starting at cutoff (or fromTimestamp if after cutoff)
          const newFromTimestamp = Math.max(fromTimestamp, cutoffTimestamp);
          if (newFromTimestamp <= toTimestamp) {
            const result = await syncLocationSales(
              supabase, creds.token, creds.firmaId, config.locationName,
              newFromTimestamp, toTimestamp, mode
            );
            combinedResult.records += result.records;
            combinedResult.total += result.total;
            combinedResult.lines += result.lines;
          }
        } else {
          // No legacy account - sync normally
          combinedResult = await syncLocationSales(
            supabase, creds.token, creds.firmaId, config.locationName,
            fromTimestamp, toTimestamp, mode
          );
        }

        results[loc] = combinedResult;
        totalRecords += combinedResult.records;
        totalAmount += combinedResult.total;
        totalLines += combinedResult.lines;
      } catch (error) {
        console.error(`Error syncing ${loc}:`, error);
        results[loc] = { records: 0, total: 0, lines: 0 };
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        message: `Synced ${totalRecords} sales records across ${Object.keys(results).length} locations`,
        summary: {
          total_amount: Math.round(totalAmount * 100) / 100,
          records_count: totalRecords,
          raw_lines_processed: totalLines,
          locations: results,
        },
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200,
      }
    );
  } catch (error: unknown) {
    console.error("Sync error:", error);
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    
    return new Response(
      JSON.stringify({
        success: false,
        error: errorMessage,
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 500,
      }
    );
  }
});
