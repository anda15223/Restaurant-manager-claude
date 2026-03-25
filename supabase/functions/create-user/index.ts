import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req: Request) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    
    // Create admin client with service role key
    const adminClient = createClient(supabaseUrl, supabaseServiceKey, {
      auth: { autoRefreshToken: false, persistSession: false }
    });

    // Create client to verify the requesting user
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: "No authorization header" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Verify the requesting user is an admin
    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } }
    });
    
    const { data: { user: requestingUser }, error: userError } = await userClient.auth.getUser();
    if (userError || !requestingUser) {
      return new Response(
        JSON.stringify({ error: "Invalid authentication" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Check if requesting user is admin
    const { data: roleData } = await adminClient
      .from("user_roles")
      .select("role")
      .eq("user_id", requestingUser.id)
      .eq("role", "super_admin")
      .maybeSingle();

    if (!roleData) {
      return new Response(
        JSON.stringify({ error: "Only super admins can create users" }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Parse request body
    const { email, password, displayName, locations, role } = await req.json();

    if (!email || !password) {
      return new Response(
        JSON.stringify({ error: "Email and password are required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Determine role based on location count (unless explicitly set to admin)
    // - Admin: explicit selection only (has global access)
    // - Manager: 2+ locations
    // - Staff: 1 location
    let userRole: string;
    if (role === "admin") {
      userRole = "admin";
    } else if (locations && locations.length >= 2) {
      userRole = "manager";
    } else {
      userRole = "staff";
    }

    // Only require locations for non-admin users
    if (userRole !== "admin" && (!locations || locations.length === 0)) {
      return new Response(
        JSON.stringify({ error: "At least one location must be selected for non-admin users" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    console.log(`Admin ${requestingUser.id} creating user: ${email} with role: ${userRole}`);

    // Create the user using admin API
    const { data: newUser, error: createError } = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true, // Auto-confirm email for admin-created users
      user_metadata: { display_name: displayName }
    });

    if (createError) {
      console.error("User creation error:", createError);
      return new Response(
        JSON.stringify({ error: createError.message }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!newUser.user) {
      return new Response(
        JSON.stringify({ error: "Failed to create user" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const userId = newUser.user.id;
    console.log(`User created with ID: ${userId}`);

    // Create profile
    const { error: profileError } = await adminClient
      .from("profiles")
      .insert({
        user_id: userId,
        display_name: displayName || null,
      });

    if (profileError) {
      console.error("Profile creation error:", profileError);
      // Don't fail completely if profile already exists
    }

    // Assign role
    const { error: roleError } = await adminClient
      .from("user_roles")
      .insert({
        user_id: userId,
        role: userRole,
      });

    if (roleError) {
      console.error("Role assignment error:", roleError);
      return new Response(
        JSON.stringify({ error: "User created but failed to assign role: " + roleError.message }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    console.log(`Assigned role '${userRole}' to user ${userId}`);

    // Assign locations (only for non-admin users, admins have access to all)
    let locationsAssigned = 0;
    if (locations && locations.length > 0) {
      const locationInserts = locations.map((location: string) => ({
        user_id: userId,
        location,
      }));

      const { error: locationError } = await adminClient
        .from("user_locations")
        .insert(locationInserts);

      if (locationError) {
        console.error("Location assignment error:", locationError);
        return new Response(
          JSON.stringify({ error: "User created but failed to assign locations: " + locationError.message }),
          { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      locationsAssigned = locations.length;
      console.log(`Assigned ${locationsAssigned} locations to user ${userId}`);
    }

    // Log audit entry
    await adminClient.from("admin_audit_log").insert({
      admin_user_id: requestingUser.id,
      action: "create_user",
      target_user_id: userId,
      target_email: email,
      details: { role: userRole, locations: locations || [], display_name: displayName },
    });

    return new Response(
      JSON.stringify({ 
        success: true, 
        userId,
        email,
        role: userRole,
        locations: locationsAssigned
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (error) {
    console.error("Unexpected error:", error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
