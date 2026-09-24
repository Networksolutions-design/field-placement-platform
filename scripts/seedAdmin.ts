import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
import { resolve } from 'path';

dotenv.config({ path: resolve(process.cwd(), '.env.seed') });

const supabaseUrl = process.env.SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceRoleKey) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.seed');
  process.exit(1);
}

const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function seedAdmin() {
  const email = 'admin@theplatform.co.tz';
  const password = 'ChangeMeImmediately123!';

  const { data, error } = await supabaseAdmin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });

  if (error) {
    console.error('Failed to create admin auth user:', error.message);
    process.exit(1);
  }

  const adminId = data.user.id;

  const { error: insertError } = await supabaseAdmin
    .from('admins')
    .insert({ id: adminId, email, role: 'superadmin' });

  if (insertError) {
    console.error('Failed to insert admins row:', insertError.message);
    process.exit(1);
  }

  console.log('Admin created successfully. UID:', adminId);
  console.log('Email:   ', email);
  console.log('Password:', password);
  console.log('Change this password after your first login.');
}

seedAdmin();