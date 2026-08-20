// HR-initiated employee removal.
//
// This runs server-side because deleting the person's login means deleting a row in
// auth.users, which needs the service role key — that key bypasses RLS and must never
// reach the browser bundle. The caller's JWT is verified here and both "are they HR"
// and "which org" are read from *their own* employee row, so the request body cannot
// widen who they are allowed to remove.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const authHeader = req.headers.get('Authorization')
  if (!authHeader) return json({ error: 'Missing authorization header' }, 401)

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  // 1. Who is calling?
  const token = authHeader.replace(/^Bearer\s+/i, '')
  const { data: userData, error: userError } = await admin.auth.getUser(token)
  if (userError || !userData.user) return json({ error: 'Invalid session' }, 401)

  // 2. Are they HR, and of which org? Both answers come from the database.
  const { data: caller, error: callerError } = await admin
    .from('employees')
    .select('id, org_id, role')
    .eq('user_id', userData.user.id)
    .maybeSingle()

  if (callerError) return json({ error: callerError.message }, 500)
  if (!caller) return json({ error: 'No employee profile for this account' }, 403)
  if (caller.role !== 'hr') return json({ error: 'Only HR can remove people' }, 403)

  // 3. Validate the payload.
  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return json({ error: 'Invalid JSON body' }, 400)
  }

  const employeeId = typeof body.employee_id === 'string' ? body.employee_id : ''
  if (!UUID.test(employeeId)) return json({ error: 'A valid employee_id is required' }, 400)
  if (employeeId === caller.id) return json({ error: "You can't remove yourself" }, 400)

  // 4. The target must be in the caller's own org. Scoping the lookup by org_id means
  //    an id from another business reads as "not found", not as a permission error.
  const { data: target, error: targetError } = await admin
    .from('employees')
    .select('id, user_id, name')
    .eq('id', employeeId)
    .eq('org_id', caller.org_id)
    .maybeSingle()

  if (targetError) return json({ error: targetError.message }, 500)
  if (!target) return json({ error: 'That employee is not on your team' }, 404)

  // 5. Delete the login first. The FK from employees.user_id cascades, which removes
  //    the profile, their punches, correction requests and rate history in one go.
  if (target.user_id) {
    const { error: authDeleteError } = await admin.auth.admin.deleteUser(target.user_id)
    if (authDeleteError) return json({ error: authDeleteError.message }, 500)
  }

  // 6. An employee invited but never signed up has no auth user to cascade from, and
  //    a cascade that already ran makes this a harmless no-op.
  const { error: rowDeleteError } = await admin
    .from('employees')
    .delete()
    .eq('id', target.id)
    .eq('org_id', caller.org_id)

  if (rowDeleteError) return json({ error: rowDeleteError.message }, 500)

  return json({ ok: true, removed: { id: target.id, name: target.name } })
})
