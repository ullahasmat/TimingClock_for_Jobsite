// Manager-initiated account creation.
//
// This runs server-side because creating an auth user needs the service role key,
// which bypasses RLS and must never reach the browser bundle. The caller's JWT is
// verified here and the target org is read from *their own* employee row — the
// request body cannot influence which organization the invitee lands in.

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

  // 2. Are they a manager, and of which org? Both answers come from the database,
  //    never from the request.
  const { data: caller, error: callerError } = await admin
    .from('employees')
    .select('id, org_id, role')
    .eq('user_id', userData.user.id)
    .maybeSingle()

  if (callerError) return json({ error: callerError.message }, 500)
  if (!caller) return json({ error: 'No employee profile for this account' }, 403)
  if (caller.role !== 'manager') return json({ error: 'Only managers can invite people' }, 403)

  // 3. Validate the payload.
  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return json({ error: 'Invalid JSON body' }, 400)
  }

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  const department = typeof body.department === 'string' ? body.department.trim() : null
  const role = body.role === 'manager' ? 'manager' : 'employee'
  const hourlyRate = Number.isFinite(Number(body.hourly_rate)) ? Number(body.hourly_rate) : 0

  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: 'A valid email is required' }, 400)
  if (!name) return json({ error: 'Name is required' }, 400)
  if (hourlyRate < 0) return json({ error: 'Hourly rate cannot be negative' }, 400)

  // 4. Record the invitation first — the signup trigger reads this row to decide
  //    which org and role the new account gets.
  const { data: invitation, error: inviteRowError } = await admin
    .from('invitations')
    .insert({
      org_id: caller.org_id,
      email,
      name,
      department: department || null,
      role,
      hourly_rate: hourlyRate,
      invited_by: caller.id,
    })
    .select()
    .single()

  if (inviteRowError) {
    if (inviteRowError.code === '23505') {
      return json({ error: 'That email already has a pending invitation.' }, 409)
    }
    return json({ error: inviteRowError.message }, 500)
  }

  // 5. Create the auth user and email them a set-password link.
  const redirectTo = typeof body.redirect_to === 'string' ? body.redirect_to : undefined
  const { error: authInviteError } = await admin.auth.admin.inviteUserByEmail(email, {
    redirectTo,
    data: { name, department },
  })

  if (authInviteError) {
    // Roll back so the manager can correct the address and retry cleanly.
    await admin.from('invitations').delete().eq('id', invitation.id)
    const alreadyExists = /already (been )?registered|already exists/i.test(authInviteError.message)
    return json(
      { error: alreadyExists ? 'That email already has an account.' : authInviteError.message },
      alreadyExists ? 409 : 500
    )
  }

  return json({ ok: true, invitation })
})
