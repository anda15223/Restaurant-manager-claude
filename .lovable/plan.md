# Multi-Tenant Migration Plan

## Vision
Transform The Fish Project from a single-company tool into a multi-tenant SaaS platform where any restaurant group can sign up, onboard their team, and manage operations independently.

---

## Phase 1: Foundation — `orgs` & `org_members`

### New Tables

**1. `orgs`**
| Column | Type | Notes |
|--------|------|-------|
| id | uuid PK | |
| name | text NOT NULL | Company name |
| slug | text UNIQUE | URL-friendly identifier |
| logo_url | text | |
| currency | text DEFAULT 'DKK' | |
| timezone | text DEFAULT 'Europe/Copenhagen' | |
| plan | text DEFAULT 'trial' | trial, starter, pro, enterprise |
| trial_ends_at | timestamptz | 14-day trial |
| is_active | boolean DEFAULT true | |
| created_at | timestamptz | |
| updated_at | timestamptz | |

**2. `org_members`**
| Column | Type | Notes |
|--------|------|-------|
| id | uuid PK | |
| org_id | uuid FK → orgs | |
| user_id | uuid FK → auth.users | |
| role | text NOT NULL | owner, admin, manager, staff, accountant |
| invited_by | uuid | |
| invited_at | timestamptz | |
| accepted_at | timestamptz | |
| is_active | boolean DEFAULT true | |
| UNIQUE(org_id, user_id) | | |

**3. `org_invitations`**
| Column | Type | Notes |
|--------|------|-------|
| id | uuid PK | |
| org_id | uuid FK → orgs | |
| email | text NOT NULL | |
| role | text NOT NULL | |
| token | text UNIQUE | For invite links |
| invited_by | uuid | |
| expires_at | timestamptz | |
| accepted_at | timestamptz | |
| created_at | timestamptz | |

### RLS Strategy
- `has_org_role(auth.uid(), org_id, role)` — security definer function
- All org-scoped tables get `org_id` column + RLS using this function
- Org owners can manage members; admins can manage data; staff read-only on their location

---

## Phase 2: Add `org_id` to Existing Tables

### Tables Requiring `org_id`

**Core identity (shared within org):**
- `products` — org_id (products are org-scoped, not global)
- `suppliers` — org_id
- `product_aliases` — org_id
- `product_pack_conversions` — org_id
- `invoice_product_mapping` — org_id
- `supplier_product_map` — org_id
- `invoice_units` — org_id (or keep global)
- `unit_conversions` — org_id

**Location & structure:**
- `locations` — org_id
- `cost_centers` — org_id
- `storage_groups` — org_id
- `storage_zones` — (inherits via storage_group)
- `location_products` — (inherits via location)

**Transactions:**
- `purchases` — org_id
- `purchase_line_items` — (inherits via purchase)
- `inventory_movements` — org_id
- `inventory_balances` — org_id
- `inventory_snapshots` — org_id
- `inventory_uploads` — org_id
- `inventory_lines` — (inherits via upload)

**Recipes & menu:**
- `recipes` — org_id
- `recipe_ingredients` — (inherits via recipe)
- `recipe_imports` — org_id
- `recipe_import_lines` — (inherits via import)
- `menu_items` — org_id

**Sales & labor:**
- `sales` — org_id
- `sales_daily` — org_id
- `sales_item_lines` — org_id
- `labor_costs` — org_id
- `staff` — org_id
- `schedules` — (inherits via staff)

**Deliveries:**
- `delivery_requests` — (inherits via location)
- `delivery_execution` — (inherits via request)

**Stock counting:**
- `shared_count_sessions` — (inherits via storage_group)
- `shared_count_entries` — (inherits via session)
- `count_allocations` — (inherits via session)
- `reconciliation_records` — org_id

**Config & audit:**
- `api_configurations` — org_id
- `dashboard_card_settings` — org_id
- `admin_audit_log` — org_id
- `ai_match_suggestions` — org_id
- `supplier_price_history` — org_id
- `supplier_expenses` — org_id
- `theoretical_consumption` — org_id

**User-level (no org_id needed):**
- `user_locations` — replaced by org_members + location assignments
- `user_roles` — replaced by org_members.role
- `login_history` — keep as-is (global)
- `profiles` — keep as-is (global)

### Migration Strategy for Existing Data
1. Create `orgs` table, insert "The Fish Project" as org #1
2. Add `org_id` columns as NULLABLE first
3. Backfill all existing rows with org #1's ID
4. Set columns to NOT NULL + add FK constraints
5. Update all RLS policies to use `has_org_role()`
6. Drop legacy `user_roles` and `user_locations` (after org_members is live)

---

## Phase 3: Onboarding Wizard

### Flow
```
Sign Up → Create Organization → Add First Location → Invite Team → Dashboard
```

### Steps
1. **Sign up** — Email/password (existing auth)
2. **Create org** — Company name, currency, timezone
3. **Add location** — Name, type (restaurant/storage/festival)
4. **Invite team** — Email + role (bulk invite)
5. **Welcome** — Redirect to dashboard with guided tour

### UI Components
- `src/pages/Onboarding.tsx` — Multi-step wizard
- `src/components/onboarding/CreateOrgStep.tsx`
- `src/components/onboarding/AddLocationStep.tsx`
- `src/components/onboarding/InviteTeamStep.tsx`
- `src/components/onboarding/WelcomeStep.tsx`

### Edge Functions
- `create-org` — Creates org + sets user as owner
- `invite-member` — Sends invite email with token
- `accept-invite` — Validates token, creates org_member

---

## Phase 4: Org Switcher & Context

### Frontend Changes
- **Org context provider** — `useOrg()` hook providing current org_id
- **Org switcher** — For users belonging to multiple orgs (e.g., consultants)
- **All queries scoped** — Every Supabase query includes `.eq('org_id', orgId)`
- **URL structure** — Consider `/app/:orgSlug/dashboard` vs query params

### Navigation Updates
- Org name in header/sidebar
- Settings page for org management
- Member management UI

---

## Phase 5: Billing (Stripe)

### Plans
| Plan | Price | Locations | Users | Features |
|------|-------|-----------|-------|----------|
| Trial | Free/14 days | 1 | 3 | Core features |
| Starter | ~299 DKK/mo | 2 | 10 | + Recipes, AI parsing |
| Pro | ~799 DKK/mo | 5 | 25 | + Forecasting, API integrations |
| Enterprise | Custom | Unlimited | Unlimited | + SSO, priority support |

### Implementation
- Stripe subscription per org
- Usage-based add-ons (extra locations, AI credits)
- Trial expiry → read-only mode (not deletion)
- Webhook for payment events

---

## Phase 6: Employee Platform (Future)

- Training modules per org
- SOP documents with read-tracking
- Company announcements
- Shift-based task checklists
- Employee self-service (availability, time-off requests)

---

## Phase 7: Referral/Agent System (Future)

- Unique referral codes per employee
- 2-month passive income on referred signups
- Referral dashboard showing earnings
- Payout tracking

---

## Implementation Order

### Sprint 1 (Foundation)
- [ ] Create `orgs`, `org_members`, `org_invitations` tables
- [ ] Create `has_org_role()` security definer function
- [ ] Backfill existing data as org #1
- [ ] Build onboarding wizard UI

### Sprint 2 (Migration)
- [ ] Add `org_id` to top 10 most critical tables (products, suppliers, purchases, locations, etc.)
- [ ] Update RLS policies for those tables
- [ ] Add `useOrg()` context provider
- [ ] Scope all queries with org_id

### Sprint 3 (Complete Migration)
- [ ] Add `org_id` to remaining tables
- [ ] Update all remaining RLS policies
- [ ] Remove legacy `user_roles` / `user_locations`
- [ ] Org settings page

### Sprint 4 (Polish)
- [ ] Invite flow with email
- [ ] Org switcher
- [ ] Member management UI
- [ ] Trial/billing prep

### Sprint 5 (Billing)
- [ ] Stripe integration
- [ ] Plan enforcement (location/user limits)
- [ ] Trial expiry handling

---

## Risks & Notes

- **Zero downtime** — All migrations must be backward-compatible during rollout
- **Existing users** — Current The Fish Project users must continue working uninterrupted
- **Performance** — `org_id` indexes on all large tables
- **Testing** — Create a test org to verify isolation before going live
- **Shared vs org-scoped** — `invoice_units` could stay global (shared knowledge benefits all). Decide per table.
