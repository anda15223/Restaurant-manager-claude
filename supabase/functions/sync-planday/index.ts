import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

// Location configuration with department IDs (fallback defaults)
const LOCATIONS: Record<string, { departmentId: number; departmentName: string; locationName: string }> = {
  "Gaia Aarhus": {
    departmentId: 164799,
    departmentName: "gyros point=5",
    locationName: "Gaia Aarhus",
  },
  "The Fish Bistro": {
    departmentId: 164798,
    departmentName: "4",
    locationName: "The Fish Bistro",
  },
  "The Fish Project Helsingor": {
    departmentId: 162008,
    departmentName: "THE FISH PROJECT HELSINGØR=8",
    locationName: "The Fish Project Helsingor",
  },
  "The Fish Project Zoo": {
    departmentId: 162006,
    departmentName: "THE FISH PROJECT ZOO=2",
    locationName: "The Fish Project Zoo",
  },
  "The Fish Project Reffen": {
    departmentId: parseInt(Deno.env.get("PLANDAY_DEPT_REFFEN") || "0"),
    departmentName: "Reffen",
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

// Get Planday credentials: DB first, then env var fallback
async function getPlandayCredentials(supabase: any): Promise<{ clientId: string; refreshToken: string } | null> {
  // Try DB first (global config)
  const dbClientId = await getDbConfig(supabase, "_global", "planday", "client_id");
  const dbRefreshToken = await getDbConfig(supabase, "_global", "planday", "refresh_token");
  
  if (dbClientId && dbRefreshToken) {
    console.log("Using Planday credentials from database");
    return { clientId: dbClientId, refreshToken: dbRefreshToken };
  }
  
  // Fallback to env vars
  const envClientId = Deno.env.get("PLANDAY_CLIENT_ID");
  const envRefreshToken = Deno.env.get("PLANDAY_REFRESH_TOKEN");
  
  if (envClientId && envRefreshToken) {
    console.log("Using Planday credentials from env vars");
    return { clientId: envClientId, refreshToken: envRefreshToken };
  }
  
  return null;
}

// Get department ID for a location: DB first, then hardcoded fallback
async function getDepartmentId(supabase: any, location: string, fallbackId: number): Promise<number> {
  const dbDeptId = await getDbConfig(supabase, location, "planday", "department_id");
  if (dbDeptId) {
    console.log(`${location}: Using department ID from database: ${dbDeptId}`);
    return parseInt(dbDeptId);
  }
  return fallbackId;
}

interface PlandayShift {
  id: number;
  employeeId: number;
  startDateTime: string;
  endDateTime: string;
  status: string;
  departmentId: number;
  positionId?: number;
}

interface PlandayEmployee {
  id: number;
  firstName: string;
  lastName: string;
  email?: string;
  departments?: number[];
  employeeGroups?: number[];
}

interface PlandayEmployeeGroup {
  id: number;
  name: string;
}

interface PlandayPayRate {
  employeeId: number;
  employeeGroupId: number;
  wageType: string | number; // Can be "HourlyRate", "ShiftRate" or 1, 2
  rate: number;
  validTo?: string;
}

// Planday API base URL
const PLANDAY_API_BASE = "https://openapi.planday.com";

// Get access token using refresh token
async function getAccessToken(clientId: string, refreshToken: string): Promise<string> {
  console.log("Getting Planday access token...");
  
  const response = await fetch("https://id.planday.com/connect/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      client_id: clientId,
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error(`Planday auth error: ${response.status} - ${errorText}`);
    throw new Error(`Planday authentication failed: ${response.status}`);
  }

  const data = await response.json();
  console.log("Successfully obtained access token");
  return data.access_token;
}

// Fetch all employees from Planday
async function fetchEmployees(accessToken: string, clientId: string): Promise<PlandayEmployee[]> {
  console.log("Fetching employees from Planday...");
  
  const allEmployees: PlandayEmployee[] = [];
  let offset = 0;
  const limit = 50;
  let hasMore = true;

  while (hasMore) {
    const response = await fetch(
      `${PLANDAY_API_BASE}/hr/v1.0/employees?limit=${limit}&offset=${offset}`,
      {
        headers: {
          "Authorization": `Bearer ${accessToken}`,
          "X-ClientId": clientId,
        },
      }
    );

    if (!response.ok) {
      const errorText = await response.text();
      console.error(`Planday employees error: ${response.status} - ${errorText}`);
      throw new Error(`Failed to fetch employees: ${response.status}`);
    }

    const data = await response.json();
    const employees = data.data || [];
    allEmployees.push(...employees);
    
    console.log(`Fetched ${employees.length} employees (offset: ${offset})`);
    
    if (employees.length < limit) {
      hasMore = false;
    } else {
      offset += limit;
    }
  }

  console.log(`Total employees fetched: ${allEmployees.length}`);
  return allEmployees;
}

// Fetch shifts for a date range, filtered by department
async function fetchShifts(
  accessToken: string,
  clientId: string,
  fromDate: string,
  toDate: string,
  departmentId: number
): Promise<PlandayShift[]> {
  console.log(`Fetching shifts from ${fromDate} to ${toDate} for department ${departmentId}...`);
  
  const response = await fetch(
    `${PLANDAY_API_BASE}/scheduling/v1.0/shifts?from=${fromDate}&to=${toDate}&departmentId=${departmentId}&limit=500`,
    {
      headers: {
        "Authorization": `Bearer ${accessToken}`,
        "X-ClientId": clientId,
      },
    }
  );

  if (!response.ok) {
    const errorText = await response.text();
    console.error(`Planday shifts error: ${response.status} - ${errorText}`);
    throw new Error(`Failed to fetch shifts: ${response.status}`);
  }

  const data = await response.json();
  const shifts = (data.data || []).filter((s: PlandayShift) => s.departmentId === departmentId);
  console.log(`Fetched ${shifts.length} shifts for department ${departmentId}`);
  return shifts;
}

// Fetch employee groups (positions/roles)
async function fetchEmployeeGroups(accessToken: string, clientId: string): Promise<PlandayEmployeeGroup[]> {
  console.log("Fetching employee groups from Planday...");
  
  const response = await fetch(`${PLANDAY_API_BASE}/hr/v1.0/employeegroups?limit=100`, {
    headers: {
      "Authorization": `Bearer ${accessToken}`,
      "X-ClientId": clientId,
    },
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error(`Planday employee groups error: ${response.status} - ${errorText}`);
    return [];
  }

  const data = await response.json();
  console.log(`Fetched ${data.data?.length || 0} employee groups`);
  return data.data || [];
}

// Calculate labor cost from shift hours
function calculateShiftCost(shift: PlandayShift, hourlyRate: number): number {
  const start = new Date(shift.startDateTime);
  const end = new Date(shift.endDateTime);
  const hours = (end.getTime() - start.getTime()) / (1000 * 60 * 60);
  return hours * hourlyRate;
}

// Fetch pay rates for an employee
async function fetchEmployeePayRates(
  accessToken: string,
  clientId: string,
  employeeId: number
): Promise<PlandayPayRate[]> {
  const response = await fetch(
    `${PLANDAY_API_BASE}/pay/v1.0/payrates/employees/${employeeId}`,
    {
      headers: {
        "Authorization": `Bearer ${accessToken}`,
        "X-ClientId": clientId,
      },
    }
  );

  if (!response.ok) {
    const errorText = await response.text();
    console.log(`Pay API for employee ${employeeId}: ${response.status} - ${errorText}`);
    return [];
  }

  const data = await response.json();
  console.log(`Pay API response for employee ${employeeId}:`, JSON.stringify(data));
  
  // Response is an array of pay rates directly
  if (Array.isArray(data)) {
    return data;
  }
  // Some API responses wrap data in a data property
  if (data?.data && Array.isArray(data.data)) {
    return data.data;
  }
  return [];
}

// Helper to format date as YYYY-MM-DD
function formatDate(date: Date): string {
  return date.toISOString().split("T")[0];
}

// Check if a shift is currently active
function isShiftActive(startDateTime: string, endDateTime: string): boolean {
  const now = new Date();
  const start = new Date(startDateTime);
  const end = new Date(endDateTime);
  return now >= start && now <= end;
}

// Sync a single location
async function syncLocation(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  accessToken: string,
  clientId: string,
  locationConfig: { departmentId: number; locationName: string },
  employees: PlandayEmployee[],
  employeeGroups: PlandayEmployeeGroup[],
  shiftsFromDate: string,
  shiftsToDate: string,
  laborFromDate: string,
  laborToDate: string
): Promise<{
  staff_synced: number;
  schedules_synced: number;
  labor_dates_synced: number;
  shifts_processed: number;
}> {
  const { departmentId, locationName } = locationConfig;
  console.log(`\n=== Syncing ${locationName} (department ${departmentId}) ===`);

  // Create employee lookup maps
  const employeeMap = new Map<number, PlandayEmployee>();
  employees.forEach((emp: PlandayEmployee) => employeeMap.set(emp.id, emp));

  const groupMap = new Map<number, string>();
  employeeGroups.forEach((grp: PlandayEmployeeGroup) => groupMap.set(grp.id, grp.name));

  // Fetch shifts for today's schedules
  const shifts = await fetchShifts(accessToken, clientId, shiftsFromDate, shiftsToDate, departmentId);

  // === SYNC STAFF (only employees with shifts in this location) ===
  console.log(`Syncing staff data for ${locationName}...`);
  
  const departmentEmployeeIds = new Set(shifts.map((s: PlandayShift) => s.employeeId));
  console.log(`Found ${departmentEmployeeIds.size} employees with shifts in ${locationName}`);
  
  const departmentEmployees = employees.filter((emp: PlandayEmployee) => 
    departmentEmployeeIds.has(emp.id)
  );
  
  const staffRecords = departmentEmployees.map((emp: PlandayEmployee) => {
    const groupId = emp.employeeGroups?.[0];
    const role = groupId ? groupMap.get(groupId) || "Staff" : "Staff";
    
    return {
      name: `${emp.firstName} ${emp.lastName}`.trim(),
      role,
      location: locationName,
    };
  });

  // Upsert staff with location
  for (const staff of staffRecords) {
    const { error } = await supabase
      .from("staff")
      .upsert(staff, { onConflict: "name", ignoreDuplicates: false });
    
    if (error && !error.message.includes("duplicate")) {
      console.error(`Error upserting staff ${staff.name}:`, error);
    }
  }
  console.log(`Synced ${staffRecords.length} staff members for ${locationName}`);

  // Get staff from database including hourly rates
  const { data: dbStaff } = await supabase.from("staff").select("id, name, hourly_rate");
  const staffIdMap = new Map<string, string>();
  const staffHourlyRateMap = new Map<string, number>();
  dbStaff?.forEach((s: { id: string; name: string; hourly_rate: number | null }) => {
    staffIdMap.set(s.name, s.id);
    if (s.hourly_rate && s.hourly_rate > 0) {
      staffHourlyRateMap.set(s.name, s.hourly_rate);
    }
  });
  console.log(`Found ${staffHourlyRateMap.size} employees with custom hourly rates`);

  // === CALCULATE LABOR COSTS FROM SHIFTS ===
  console.log(`Calculating labor costs from shifts (${laborFromDate} to ${laborToDate})...`);
  
  const yearShifts = await fetchShifts(
    accessToken,
    clientId,
    laborFromDate,
    laborToDate,
    departmentId
  );
  console.log(`Fetched ${yearShifts.length} shifts for labor calculation and schedules`);
  
  // Default hourly rate (fallback if no rate found in Planday)
  const DEFAULT_HOURLY_RATE = 184;
  // Note: ATP is typically handled separately in Danish payroll, removing from shift cost
  
  // Fetch pay rates for employees from Planday
  const uniqueEmployeeIds = [...new Set(yearShifts.map((s: PlandayShift) => s.employeeId))];
  const employeePayRates = new Map<number, number>();
  
  console.log(`Fetching pay rates for ${uniqueEmployeeIds.length} employees from Planday Pay API...`);
  for (const empId of uniqueEmployeeIds) {
    try {
      const rates = await fetchEmployeePayRates(accessToken, clientId, empId);
      // Look for HourlyRate (wageType is a string "HourlyRate" or "ShiftRate")
      const hourlyRate = rates.find((r: PlandayPayRate) => 
        r.wageType === "HourlyRate" || r.wageType === 1 || (r.rate > 0 && !r.wageType)
      );
      if (hourlyRate && hourlyRate.rate > 0) {
        employeePayRates.set(empId, hourlyRate.rate);
        const emp = employeeMap.get(empId);
        const empName = emp ? `${emp.firstName} ${emp.lastName}` : `ID ${empId}`;
        console.log(`Found hourly rate for ${empName}: ${hourlyRate.rate} kr`);
      }
    } catch (e) {
      console.error(`Error fetching pay rate for employee ${empId}:`, e);
    }
  }
  console.log(`Found pay rates for ${employeePayRates.size} out of ${uniqueEmployeeIds.length} employees`);
  
  // Calculate labor by date
  const laborByDate = new Map<string, number>();
  
  for (const shift of yearShifts) {
    const shiftDate = shift.startDateTime.split("T")[0];
    
    const employee = employeeMap.get(shift.employeeId);
    const employeeName = employee ? `${employee.firstName} ${employee.lastName}`.trim() : null;
    
    let hourlyRate = DEFAULT_HOURLY_RATE;
    if (employeeName && staffHourlyRateMap.has(employeeName)) {
      hourlyRate = staffHourlyRateMap.get(employeeName)!;
    } else if (employeePayRates.has(shift.employeeId)) {
      hourlyRate = employeePayRates.get(shift.employeeId)!;
    }
    
    // Calculate cost without ATP (ATP is typically handled in payroll systems separately)
    const cost = calculateShiftCost(shift, hourlyRate);
    
    const existing = laborByDate.get(shiftDate) || 0;
    laborByDate.set(shiftDate, existing + cost);
  }
  
  console.log(`Calculated labor costs for ${laborByDate.size} dates`);

  // Upsert labor costs
  for (const [date, totalCost] of laborByDate) {
    const { error } = await supabase
      .from("labor_costs")
      .upsert({
        date,
        total_cost: Math.round(totalCost * 100) / 100,
        location: locationName,
      }, { onConflict: "date,location" });
    
    if (error) {
      console.error(`Error upserting labor cost for ${date}:`, error);
    }
  }
  console.log(`Synced labor costs for ${laborByDate.size} dates`);

  // === SYNC SCHEDULES ===
  console.log("Syncing schedules from year shifts...");
  
  // Get ALL staff IDs for this location so we can clean up removed shifts
  const { data: locationStaff } = await supabase
    .from("staff")
    .select("id")
    .eq("location", locationName);
  const allLocationStaffIds = (locationStaff || []).map((s: { id: string }) => s.id);
  
  const shiftsByDate = new Map<string, PlandayShift[]>();
  for (const shift of yearShifts) {
    const shiftDate = shift.startDateTime.split("T")[0];
    if (!shiftsByDate.has(shiftDate)) {
      shiftsByDate.set(shiftDate, []);
    }
    shiftsByDate.get(shiftDate)!.push(shift);
  }
  
  // Collect all dates in the sync range to also clean dates with zero shifts
  const allDatesInRange = new Set<string>();
  const rangeStart = new Date(laborFromDate);
  const rangeEnd = new Date(laborToDate);
  for (let d = new Date(rangeStart); d <= rangeEnd; d.setDate(d.getDate() + 1)) {
    allDatesInRange.add(formatDate(d));
  }
  
  let totalSchedulesSynced = 0;
  
  // Delete all existing schedules for this location's staff in the entire sync range,
  // then re-insert only current shifts. This ensures removed shifts are cleaned up.
  if (allLocationStaffIds.length > 0) {
    // Delete in batches of dates to avoid overly large queries
    const { error: deleteError } = await supabase
      .from("schedules")
      .delete()
      .gte("date", laborFromDate)
      .lte("date", laborToDate)
      .in("staff_id", allLocationStaffIds);
    
    if (deleteError) {
      console.error(`Error bulk-deleting schedules for ${locationName}:`, deleteError);
    } else {
      console.log(`Cleared existing schedules for ${locationName} from ${laborFromDate} to ${laborToDate}`);
    }
  }
  
  for (const [date, dateShifts] of shiftsByDate) {
    // Prepare schedule records with deduplication
    const seenKeys = new Set<string>();
    const scheduleRecords = dateShifts
      .map((shift: PlandayShift) => {
        const employee = employeeMap.get(shift.employeeId);
        if (!employee) return null;

        const staffName = `${employee.firstName} ${employee.lastName}`.trim();
        const staffId = staffIdMap.get(staffName);
        
        if (!staffId) {
          console.warn(`No staff ID found for: ${staffName}`);
          return null;
        }

        const startTime = new Date(shift.startDateTime).toTimeString().slice(0, 5);
        const endTime = new Date(shift.endDateTime).toTimeString().slice(0, 5);

        // Deduplicate by staff_id + date + start_time + end_time
        const key = `${staffId}|${date}|${startTime}|${endTime}`;
        if (seenKeys.has(key)) {
          console.warn(`Skipping duplicate shift for ${staffName} on ${date} ${startTime}-${endTime}`);
          return null;
        }
        seenKeys.add(key);

        return {
          staff_id: staffId,
          date,
          start_time: startTime + ":00",
          end_time: endTime + ":00",
          is_active: isShiftActive(shift.startDateTime, shift.endDateTime),
          location: locationName,
        };
      })
      .filter((r: unknown): r is NonNullable<typeof r> => r !== null);

    if (scheduleRecords.length > 0) {
      const { error } = await supabase.from("schedules").insert(scheduleRecords);
      if (error) {
        console.error(`Error inserting schedules for ${date}:`, error);
      } else {
        totalSchedulesSynced += scheduleRecords.length;
      }
    }
  }
  console.log(`Synced ${totalSchedulesSynced} schedules across ${shiftsByDate.size} dates`);

  return {
    staff_synced: staffRecords.length,
    schedules_synced: totalSchedulesSynced,
    labor_dates_synced: laborByDate.size,
    shifts_processed: yearShifts.length,
  };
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

    // === PROCEED WITH PLANDAY SYNC ===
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

    // Get Planday credentials from DB first, then env vars
    const plandayCreds = await getPlandayCredentials(supabase);

    if (!plandayCreds) {
      console.error("Missing Planday credentials");
      throw new Error("Planday credentials not configured. Please configure them in Admin > API Configurations.");
    }

    const PLANDAY_CLIENT_ID = plandayCreds.clientId;
    const PLANDAY_REFRESH_TOKEN = plandayCreds.refreshToken;

    // Get request body for optional parameters
    let mode: "today" | "week" | "month" | "year" | "labor-only" = "today";
    let location: string | null = null; // null means sync all locations
    
    if (req.method === "POST") {
      const body = await req.json().catch(() => ({}));
      mode = body.mode || "today";
      location = body.location || null;
    }

    console.log(`Starting Planday sync - mode: ${mode}, location: ${location || "all"}`);

    // Calculate date ranges
    const now = new Date();
    let shiftsFromDate: string;
    let shiftsToDate: string = formatDate(now);

    if (mode === "month") {
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
      shiftsFromDate = formatDate(monthStart);
    } else if (mode === "week") {
      const weekStart = new Date(now);
      const day = weekStart.getDay();
      const diff = weekStart.getDate() - day + (day === 0 ? -6 : 1);
      weekStart.setDate(diff);
      shiftsFromDate = formatDate(weekStart);
    } else {
      shiftsFromDate = formatDate(now);
    }

    // Labor costs date range
    const yearStart = new Date(now.getFullYear(), 0, 1);
    const laborFromDate = formatDate(yearStart);
    
    const weekEnd = new Date(now);
    const dayOfWeek = weekEnd.getDay();
    const daysUntilSunday = dayOfWeek === 0 ? 0 : 7 - dayOfWeek;
    weekEnd.setDate(weekEnd.getDate() + daysUntilSunday);
    
    const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    const laborToDate = formatDate(monthEnd > weekEnd ? monthEnd : weekEnd);

    // Get access token
    const accessToken = await getAccessToken(PLANDAY_CLIENT_ID, PLANDAY_REFRESH_TOKEN);

    // Fetch common data
    const [employees, employeeGroups] = await Promise.all([
      fetchEmployees(accessToken, PLANDAY_CLIENT_ID),
      fetchEmployeeGroups(accessToken, PLANDAY_CLIENT_ID),
    ]);

    // Determine which locations to sync
    const locationsToSync = location 
      ? [location]
      : Object.keys(LOCATIONS);

    const results: Record<string, {
      staff_synced: number;
      schedules_synced: number;
      labor_dates_synced: number;
      shifts_processed: number;
    }> = {};

    let totalStaff = 0;
    let totalSchedules = 0;
    let totalLaborDates = 0;
    let totalShifts = 0;

    for (const loc of locationsToSync) {
      const config = LOCATIONS[loc as keyof typeof LOCATIONS];
      if (!config) {
        console.warn(`Unknown location: ${loc}`);
        continue;
      }

      // Override department ID from DB if available
      const deptId = await getDepartmentId(supabase, loc, config.departmentId);
      const locationConfig = { ...config, departmentId: deptId };

      if (locationConfig.departmentId === 0) {
        console.warn(`${loc}: No department ID configured, skipping...`);
        continue;
      }

      try {
        const result = await syncLocation(
          supabase,
          accessToken,
          PLANDAY_CLIENT_ID,
          locationConfig,
          employees,
          employeeGroups,
          shiftsFromDate,
          shiftsToDate,
          laborFromDate,
          laborToDate
        );
        results[loc] = result;
        totalStaff += result.staff_synced;
        totalSchedules += result.schedules_synced;
        totalLaborDates += result.labor_dates_synced;
        totalShifts += result.shifts_processed;
      } catch (error) {
        console.error(`Error syncing ${loc}:`, error);
        results[loc] = { staff_synced: 0, schedules_synced: 0, labor_dates_synced: 0, shifts_processed: 0 };
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        message: `Planday sync completed for ${Object.keys(results).length} locations`,
        summary: {
          staff_synced: totalStaff,
          schedules_synced: totalSchedules,
          labor_dates_synced: totalLaborDates,
          shifts_processed: totalShifts,
          locations: results,
        },
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200,
      }
    );
  } catch (error: unknown) {
    console.error("Planday sync error:", error);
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
